#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use tauri::Manager;
use tauri_plugin_dialog::DialogExt;
mod omr;
struct OmrState(std::sync::Arc<omr::OmrManager>);
#[tauri::command]
fn omr_health(state: tauri::State<OmrState>) -> bool {
    state.0.available()
}
#[tauri::command]
fn omr_start(
    state: tauri::State<OmrState>,
    name: String,
    data: Vec<u8>,
    pages: Vec<u32>,
) -> Result<String, String> {
    state.0.start(&name, data, pages)
}
#[tauri::command]
fn omr_status(state: tauri::State<OmrState>, id: String) -> Result<omr::JobStatus, String> {
    state.0.status(&id)
}
#[tauri::command]
fn omr_cancel(state: tauri::State<OmrState>, id: String) -> Result<(), String> {
    state.0.cancel(&id)
}
#[tauri::command]
fn omr_bridge(state: tauri::State<OmrState>) -> Result<omr::BridgeInfo, String> {
    state.0.bridge()
}
#[tauri::command]
fn set_ui_language(app: tauri::AppHandle, language: String) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        window
            .set_title(if language == "en" {
                "Keyano Piano Studio"
            } else {
                "Keyano 鋼琴練習室"
            })
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}
fn export_extension(name: &str, size: usize) -> Result<&'static str, String> {
    if size > 5_000_000 {
        return Err("匯出檔案超過 5 MB".into());
    }
    match name {
        "keyano.json" | "keyano-settings.json" | "keylight.json" | "keylight-settings.json" => {
            Ok("json")
        }
        "keyano.mid" | "keylight.mid" => Ok("mid"),
        "keyano.musicxml" | "keylight.musicxml" => Ok("musicxml"),
        _ => Err("不支援的匯出格式".into()),
    }
}

#[tauri::command]
async fn save_source(app: tauri::AppHandle, language: Option<String>) -> Result<bool, String> {
    let source = app
        .path()
        .resource_dir()
        .map_err(|e| e.to_string())?
        .join("source/keyano-source.tar.gz");
    if !source.is_file() {
        return Err("對應原始碼封裝遺失，請重新建置 App".into());
    }
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title(if language.as_deref() == Some("en") {
            "Save corresponding source"
        } else {
            "儲存對應原始碼"
        })
        .set_file_name("keyano-source.tar.gz")
        .save_file(move |path| {
            let _ = sender.send(path);
        });
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = receiver.recv().map_err(|e| e.to_string())? else {
            return Ok(false);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        std::fs::copy(source, path).map_err(|e| format!("無法儲存檔案：{e}"))?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

// The frontend never supplies an output path. The OS save dialog grants the
// destination, and Rust writes only the bytes of this particular export.
#[tauri::command]
async fn save_export(
    app: tauri::AppHandle,
    name: String,
    data: Vec<u8>,
    language: Option<String>,
) -> Result<bool, String> {
    let extension = export_extension(&name, data.len())?;
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title(if language.as_deref() == Some("en") {
            "Save Keyano file"
        } else {
            "儲存 Keyano 檔案"
        })
        .set_file_name(&name)
        .add_filter("Keyano", &[extension])
        .save_file(move |path| {
            let _ = sender.send(path);
        });
    tauri::async_runtime::spawn_blocking(move || {
        let Some(file) = receiver.recv().map_err(|e| e.to_string())? else {
            return Ok(false);
        };
        let path = file.into_path().map_err(|e| e.to_string())?;
        std::fs::write(path, data).map_err(|e| format!("無法儲存檔案：{e}"))?;
        Ok(true)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn smoke_trace(message: String) -> Result<(), String> {
    if !cfg!(debug_assertions) || std::env::var("KEYLIGHT_SMOKE").as_deref() != Ok("1") {
        return Err("Smoke disabled".into());
    }
    std::fs::write("build/native-progress.txt", message).map_err(|e| e.to_string())
}
#[tauri::command]
fn smoke_result(app: tauri::AppHandle, report: String) -> Result<(), String> {
    if !cfg!(debug_assertions) || std::env::var("KEYLIGHT_SMOKE").as_deref() != Ok("1") {
        return Err("Smoke test disabled".into());
    }
    if report.len() > 20000 {
        return Err("Report too large".into());
    }
    std::fs::write("build/native-smoke.json", report).map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

fn main() {
    let mut context = tauri::generate_context!();
    if cfg!(debug_assertions) && std::env::var("KEYLIGHT_SMOKE").as_deref() == Ok("1") {
        context.config_mut().app.windows[0].url =
            tauri::WebviewUrl::App("index.html?test=1".into());
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_export, save_source, set_ui_language, smoke_result,smoke_trace,omr_health,omr_start,omr_status,omr_cancel,omr_bridge])
        .setup(|app| {
            let bundled = app.path().resource_dir()?.join("omr/keyano-omr/keyano-omr");
            let engine = if bundled.is_file() { bundled } else {
                std::env::var_os("KEYANO_OMR_ENGINE").map(std::path::PathBuf::from)
                    .filter(|p| p.is_absolute())
                    .unwrap_or_else(|| std::path::PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/../build/omr/runtime/keyano-omr/keyano-omr")))
            };
            app.manage(OmrState(omr::OmrManager::new(engine)));
            if cfg!(debug_assertions) && std::env::var("KEYLIGHT_SMOKE").as_deref() == Ok("1") {
                let window = app.get_webview_window("main").expect("main window");
                let fixture = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/fixtures/piano.mp3"))
                    .map_err(|e| format!("MP3 smoke fixture: {e}"))?;
                let script = r#"
                    const run = async () => {
                      let report;
                      try {
                        const initialLanguage=I18n.locale;
                        const invoke=window.__TAURI__.core.invoke;
                        if(!await invoke('omr_health'))throw Error('Bundled recognition worker unavailable');
                        const pairing=await invoke('omr_bridge');
                        const unauth=await fetch(pairing.url+'/health');
                        if(unauth.status!==401)throw Error('Unpaired loopback request accepted');
                        const health=await fetch(pairing.url+'/health',{headers:{Authorization:'Bearer '+pairing.token}});
                        if(!health.ok)throw Error('Paired loopback request failed');
                        const recognition=[];
                        for(const [name,bytes,pages] of KEYANO_OMR_FIXTURES){
                          const id=await invoke('omr_start',{name,data:bytes,pages});
                          let state;
                          for(let tries=0;tries<240;tries++){
                            state=await invoke('omr_status',{id});
                            if(state.state!=='running')break;
                            await new Promise(r=>setTimeout(r,500));
                          }
                          if(state.state!=='done')throw Error('Native '+name+' recognition: '+JSON.stringify(state));
                          const parsed=MusicXML.parse(await ScoreIO.xml(Uint8Array.from(atob(state.scores[0].data),c=>c.charCodeAt(0))));
                          const pitches=parsed.project.notes.filter(n=>!n.rest).map(n=>n.pitch);
                          if(![48,60,62,64,67,72].every(p=>pitches.includes(p)))throw Error('Native '+name+' missing expected pitches: '+pitches);
                          recognition.push({name,notes:pitches.length,pages:pages.length,chord:parsed.project.notes.some(root=>[60,64,67].every(p=>parsed.project.notes.some(n=>n.pitch===p&&n.start===root.start)))});
                        }
                        const scoreBefore=document.querySelectorAll('#staff .note').length;
                        document.querySelector('#scoreImport').click();
                        const imageTransfer=new DataTransfer();
                        imageTransfer.items.add(new File([new Uint8Array(KEYANO_OMR_FIXTURES[0][1])],'score.png',{type:'image/png'}));
                        document.querySelector('#scoreFile').files=imageTransfer.files;
                        await document.querySelector('#scoreFile').onchange();
                        await document.querySelector('#scoreRecognize').onclick();
                        if(document.querySelector('#scoreApply').disabled)throw Error('Native recognition preview failed: '+document.querySelector('#scoreMessage').textContent);
                        if(document.querySelectorAll('#staff .note').length!==scoreBefore)throw Error('Recognition mutated score before apply');
                        document.querySelector('#scoreApply').click();
                        const applied=document.querySelectorAll('#staff .note').length;
                        if(applied<6)throw Error('Recognition apply missing notes');
                        document.querySelector('#undo').click();
                        if(document.querySelectorAll('#staff .note').length!==scoreBefore)throw Error('Recognition undo failed');
                        const cancelId=await invoke('omr_start',{name:'score.pdf',data:KEYANO_OMR_PDF,pages:[1,2]});
                        await new Promise(r=>setTimeout(r,2000));await invoke('omr_cancel',{id:cancelId});
                        await new Promise(r=>setTimeout(r,800));
                        const cancelled=await invoke('omr_status',{id:cancelId});
                        if(cancelled.state!=='cancelled')throw Error('Native cancellation failed: '+JSON.stringify(cancelled));

                        const assessment=new PerformanceEvaluator([{id:1,pitch:60,start:0,duration:1},{id:2,pitch:64,start:0,duration:1},{id:3,rest:true,start:1,duration:1}],2);
                        assessment.down('a',60,0);assessment.down('b',64,.03);assessment.up('a',1);assessment.up('b',1.02);assessment.advance(2);
                        const core={backend:assessment.backend,correct:assessment.summary().correct,bytes:globalThis.KeyanoCore?.bytes};
                        assessment.dispose();
                        if(core.backend!=='rust-wasm'||core.correct!==3)throw Error('Native Rust assessment failed: '+JSON.stringify(core));
                        I18n.setLocale('zh-Hant',{persist:false});
                        const count=await PianoAudio.ready;
                        const c=new OfflineAudioContext(2,22050,44100),engine=new PianoAudio(c,{wave:'felt',volume:.65,brightness:.4,reverb:.18,attack:1,release:1});
                        engine.press(261.625565,85);
                        const buffer=await c.startRendering();let peak=0;
                        for(const v of buffer.getChannelData(0))peak=Math.max(peak,Math.abs(v));
                        const audioFile=new File([new Uint8Array(KEYLIGHT_MP3_BYTES)],'piano.mp3',{type:'audio/mpeg'});
                        const decoded=await AudioTranscription.decode(audioFile),transcriber=new AudioTranscription.Engine();
                        const result=await Promise.race([transcriber.run(AudioTranscription.samples(decoded,0,6.5),{threshold:.6,minMs:90}),new Promise((_,reject)=>setTimeout(()=>reject(Error('Native transcription timeout')),45000))]);
                        transcriber.cancel();
                        const expected=[[.5,60],[1,62],[1.5,64],[2,60],[2,64],[2,67],[3.5,72],[4,74],[4.5,76],[5,53],[5,57],[5,60]];
                        const matched=expected.filter(([start,pitch])=>result.notes.some(n=>n.pitch===pitch&&Math.abs(n.start-start)<.12)).length;
                        if(matched!==12)throw Error('Native transcription missing notes: '+matched);
                        const score=MusicXML.parse(await ScoreIO.xml(new Uint8Array(KEYLIGHT_XML_BYTES)));
                        const chord=[60,64,67].every(p=>score.project.notes.some(n=>!n.rest&&n.pitch===p&&n.start===0));
                        if(!chord)throw Error('Native MusicXML chord missing');
                        const notationProject=MusicTheory.validate({notes:[{pitch:61,start:0,duration:1,velocity:85,written:{step:'D',alter:-1,octave:4},accidental:true}],keySignature:{fifths:-3,mode:'major'},repeats:[{start:0,end:4,times:2}]});
                        const notationRoundTrip=MusicXML.parse(MusicTheory.musicXML(notationProject)).project,notationPlan=ScoreNotation.playback(notationRoundTrip);
                        const notation={fifths:notationRoundTrip.keySignature.fifths,flat:notationRoundTrip.notes[0].written?.alter===-1,repeat:notationRoundTrip.repeats.length,expanded:notationPlan.notes.filter(n=>!n.rest).length};
                        if(notation.fifths!==-3||!notation.flat||notation.repeat!==1||notation.expanded!==2)throw Error('Native score notation round trip failed');
                        const transportPlan=ScoreTransport.plan(notationProject,.5);
                        if(transportPlan.start!==.5||transportPlan.notes[0].duration!==.5)throw Error('Native selected start failed');
                        const previewButton=document.querySelector('#pitchPreviewToggle'),previewWasOn=previewButton.getAttribute('aria-pressed')==='true';
                        if(!previewWasOn)previewButton.click();
                        const previewKey=document.querySelector('.key[data-pitch="60"]');
                        previewKey.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',bubbles:true,cancelable:true}));
                        const livePreview=!!document.querySelector('#pitchPreview .live-note');
                        previewKey.dispatchEvent(new KeyboardEvent('keyup',{key:'Enter',code:'Enter',bubbles:true,cancelable:true}));
                        if(!livePreview||document.querySelector('#pitchPreview .live-note'))throw Error('Native live notation failed');
                        if(!previewWasOn)previewButton.click();
                        const transport={start:transportPlan.start,clipped:transportPlan.notes[0].duration,livePreview,countSetting:!!document.querySelector('#countInBeats')};
                        const priorView=document.querySelector('#computerView').getAttribute('aria-pressed')==='true';
                        document.querySelector('#computerView').click();
                        const computer={keys:document.querySelectorAll('#computerKeyboard button').length,visible:!document.querySelector('#computerKeyboardView').hidden,colors:document.querySelector('#computerKeyboard [data-code="KeyZ"]').classList.contains('white')&&document.querySelector('#computerKeyboard [data-code="KeyS"]').classList.contains('black')};
                        if(computer.keys!==59||!computer.visible||!computer.colors)throw Error('Native computer keyboard view failed');
                        if(!priorView)document.querySelector('#pianoView').click();
                        document.querySelector('#openKeyboardSettings').click();
                        document.querySelector('#physicalKeyboard [data-code="KeyZ"]').click();
                        const keyboard={physicalKeys:document.querySelectorAll('#physicalKeyboard button').length,functionKeys:document.querySelectorAll('#physicalKeyboard [data-code^="F"]').length,editor:!!document.querySelector('#physicalPitch'),rowLabels:document.querySelector('#placeLeft').getAttribute('aria-label').includes('下排')};
                        if(keyboard.physicalKeys!==59||keyboard.functionKeys!==12||!keyboard.editor||!keyboard.rowLabels)throw Error('Native keyboard configuration failed');
                        const pianoKeys=[...document.querySelectorAll('.key')],whiteKeys=document.querySelectorAll('.key.white').length,blackKeys=document.querySelectorAll('.key.black').length;
                        if(pianoKeys.length!==88||whiteKeys!==52||blackKeys!==36||pianoKeys[0].dataset.pitch!=='21'||pianoKeys.at(-1).dataset.pitch!=='108')throw Error('Native 88-key piano range failed');
                        I18n.setLocale('en',{persist:false});
                        await window.__TAURI__.core.invoke('set_ui_language',{language:'en'});
                        const i18n={english:document.documentElement.lang==='en'&&document.title==='Keyano Piano Studio',nativeError:I18n.t('匯出檔案超過 5 MB')==='The export file exceeds 5 MB'};
                        I18n.setLocale('zh-Hant',{persist:false});
                        await window.__TAURI__.core.invoke('set_ui_language',{language:'zh-Hant'});
                        i18n.chinese=document.documentElement.lang==='zh-Hant'&&document.querySelector('#soundTab').getAttribute('aria-label')==='音色與調音';
                        if(!i18n.english||!i18n.chinese||!i18n.nativeError)throw Error('Native localization failed');
                        I18n.setLocale(initialLanguage,{persist:false});
                        report={samples:count,keys:pianoKeys.length,whiteKeys,blackKeys,presets:document.querySelectorAll('#presets button').length,font:document.fonts.check('40px Bravura'),bridge:!!window.__TAURI__.core.invoke,peak,transcription:{backend:result.backend,matched,recognized:result.notes.length},scoreImport:{notes:score.project.notes.length,chord,recognition,cancelled:cancelled.state,authenticated:health.ok,reviewApplyUndo:applied>=6},keyboard,notation,transport,computer,i18n,core,errors:[]};
                      } catch(e) { report={errors:[String(e),String(e.cause||'')]}; }
                      await window.__TAURI__.core.invoke('smoke_result',{report:JSON.stringify(report)});
                    };
                    if(document.readyState==='complete')run();else addEventListener('load',run,{once:true});
                "#;
                let omr_fixtures: Vec<serde_json::Value> = ["png", "jpg", "pdf"].iter().map(|ext| {
                    let data = std::fs::read(format!("{}/../tests/fixtures/score.{ext}", env!("CARGO_MANIFEST_DIR"))).unwrap();
                    serde_json::json!([format!("score.{ext}"), data, if *ext == "pdf" { vec![1,2] } else { vec![1] }])
                }).collect();
                let script = script.replace("KEYANO_OMR_FIXTURES", &serde_json::to_string(&omr_fixtures)?).replace("KEYANO_OMR_PDF", &serde_json::to_string(&omr_fixtures[2][1])?);
                window.eval(&script.replace("KEYLIGHT_MP3_BYTES", &format!("{:?}", fixture)).replace("KEYLIGHT_XML_BYTES",&format!("{:?}",std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"),"/../tests/fixtures/score.mxl"))?)))?;
            }
            Ok(())
        })
        .build(context)
        .expect("無法啟動 Keyano")
        .run(|app, event| if matches!(event, tauri::RunEvent::ExitRequested { .. }) { app.state::<OmrState>().0.shutdown(); std::thread::sleep(std::time::Duration::from_millis(300)); });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn exports_are_limited_to_known_names_and_size() {
        for (name, extension) in [
            ("keyano.json", "json"),
            ("keyano-settings.json", "json"),
            ("keyano.mid", "mid"),
            ("keyano.musicxml", "musicxml"),
        ] {
            assert_eq!(export_extension(name, 1024).unwrap(), extension);
        }
        assert_eq!(
            export_extension("keylight.musicxml", 1024).unwrap(),
            "musicxml"
        );
        assert!(export_extension("../private.json", 1024).is_err());
        assert!(export_extension("../keyano.json", 1024).is_err());
        assert!(export_extension("keyano.json", 5_000_001).is_err());
        assert!(export_extension("keylight.json", 5_000_001).is_err());
        assert!(export_extension("keylight.mid", 5_000_000).is_ok());
    }
}
