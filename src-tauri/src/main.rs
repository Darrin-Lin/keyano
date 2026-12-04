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

// The frontend never supplies an output path. The OS save dialog grants the
// destination, and Rust writes only the bytes of this particular export.
#[tauri::command]
async fn save_export(app: tauri::AppHandle, name: String, data: Vec<u8>) -> Result<bool, String> {
    let extension = export_extension(&name, data.len())?;
    let (sender, receiver) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_title("儲存 Keyano 檔案")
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
fn smoke_trace(message:String)->Result<(),String>{
    if !cfg!(debug_assertions)||std::env::var("KEYLIGHT_SMOKE").as_deref()!=Ok("1"){return Err("Smoke disabled".into());}
    std::fs::write("build/native-progress.txt",message).map_err(|e|e.to_string())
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
    let mut context=tauri::generate_context!();
    if cfg!(debug_assertions) && std::env::var("KEYLIGHT_SMOKE").as_deref()==Ok("1") {
        context.config_mut().app.windows[0].url=tauri::WebviewUrl::App("index.html?test=1".into());
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![save_export, smoke_result,smoke_trace,omr_health,omr_start,omr_status,omr_cancel,omr_bridge])
        .setup(|app| {
            let bundled=app.path().resource_dir()?.join("omr/Audiveris.app/Contents/MacOS/Audiveris");
            let development=std::path::PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"),"/../vendor/omr/Audiveris.app/Contents/MacOS/Audiveris"));
            app.manage(OmrState(omr::OmrManager::new(if bundled.is_file(){bundled}else{development})));
            if cfg!(debug_assertions) && std::env::var("KEYLIGHT_SMOKE").as_deref() == Ok("1") {
                let window = app.get_webview_window("main").expect("main window");
                let fixture = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../tests/fixtures/piano.mp3"))
                    .map_err(|e| format!("MP3 smoke fixture: {e}"))?;
                let score_fixture=std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"),"/../tests/fixtures/score.png"))?;
                let pdf_fixture=std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"),"/../tests/fixtures/score.pdf"))?;
                let script = r#"
                    const run = async () => {
                      let report;
                      try {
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
                        if(!await window.__TAURI__.core.invoke('omr_health'))throw Error('Native OMR engine missing');
                        const scoreBytes=new Uint8Array(KEYLIGHT_SCORE_BYTES),scoreFile=new File([scoreBytes],'score.png');
                        const source=await ScoreIO.open(scoreFile),preview=await source.canvas(1);source.destroy();
                        await window.__TAURI__.core.invoke('smoke_trace',{message:'Opening PDF'});
                        const pdfSource=await Promise.race([ScoreIO.open(new File([new Uint8Array(KEYLIGHT_PDF_BYTES)],'score.pdf')),new Promise((_,reject)=>setTimeout(()=>reject(Error('PDF open timeout')),35000))]);
                        await window.__TAURI__.core.invoke('smoke_trace',{message:'Rendering PDF'});
                        const pdfPages=pdfSource.pages,pdfPreview=await pdfSource.canvas(2);pdfSource.destroy();
                        if(pdfPages!==2||pdfPreview.width<500)throw Error('Native PDF preview failed');
                        const job=await window.__TAURI__.core.invoke('omr_start',{name:'score.png',data:Array.from(scoreBytes),pages:[1]});
                        let state;const deadline=Date.now()+120000;
                        do{state=await window.__TAURI__.core.invoke('omr_status',{id:job});if(state.state!=='running')break;if(Date.now()>deadline)throw Error('Native OMR timeout');await new Promise(r=>setTimeout(r,200));}while(true);
                        if(state.state!=='done')throw Error(state.message);
                        const score=MusicXML.parse(await ScoreIO.xml(ScoreIO.bytes(state.scores[0].data)));
                        const chord=[60,64,67].every(p=>score.project.notes.some(n=>!n.rest&&n.pitch===p&&n.start===0));
                        if(!chord)throw Error('Native OMR chord missing');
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
                        report={samples:count,keys:pianoKeys.length,whiteKeys,blackKeys,presets:document.querySelectorAll('#presets button').length,font:document.fonts.check('40px Bravura'),bridge:!!window.__TAURI__.core.invoke,peak,transcription:{backend:result.backend,matched,recognized:result.notes.length},omr:{preview:preview.width,pdfPages,notes:score.project.notes.length,chord},keyboard,notation,transport,computer,errors:[]};
                      } catch(e) { report={errors:[String(e),String(e.cause||'')]}; }
                      await window.__TAURI__.core.invoke('smoke_result',{report:JSON.stringify(report)});
                    };
                    if(document.readyState==='complete')run();else addEventListener('load',run,{once:true});
                "#;
                window.eval(&script.replace("KEYLIGHT_MP3_BYTES", &format!("{:?}", fixture)).replace("KEYLIGHT_SCORE_BYTES",&format!("{:?}",score_fixture)).replace("KEYLIGHT_PDF_BYTES",&format!("{:?}",pdf_fixture)))?;
            }
            Ok(())
        })
        .build(context)
        .expect("無法啟動 Keyano")
        .run(|app,event|if matches!(event,tauri::RunEvent::ExitRequested{..}){app.state::<OmrState>().0.shutdown();std::thread::sleep(std::time::Duration::from_millis(300));});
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
