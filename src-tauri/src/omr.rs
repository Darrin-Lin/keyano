//! Audiveris runs as a separate, unmodified offline program. Only validated
//! document bytes enter an isolated temporary directory; no client-supplied
//! paths, commands or Java options are accepted.
use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Serialize;
use std::{
    fs,
    io::Read,
    path::PathBuf,
    process::{Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant},
};
use tiny_http::{Header, Method, Response, Server, StatusCode};
use uuid::Uuid;
const MAX_FILE: usize = 32_000_000;
fn engine_error(log: &str) -> String {
    if log.contains("too low interline") || log.contains("resolution is too low") {
        "琴譜解析度太低，五線譜線距不足；請開啟圖片自動改善，或改用較高解析度原圖（建議 300 DPI）。".into()
    } else if log.contains("OutOfMemoryError") || log.contains("Java heap space") {
        "辨識記憶體不足，請減少頁數或分批辨識。".into()
    } else if log.contains("No staff") || log.contains("No staves") {
        "未找到可辨識的五線譜，請使用清晰、端正的印刷琴譜。".into()
    } else {
        "辨識引擎未能完成，請展開失敗原因，或嘗試較清晰的原圖及較少頁數。".into()
    }
}
struct Running(std::process::Child);
impl std::ops::Deref for Running {type Target=std::process::Child;fn deref(&self)->&Self::Target{&self.0}}
impl std::ops::DerefMut for Running {fn deref_mut(&mut self)->&mut Self::Target{&mut self.0}}
impl Drop for Running {fn drop(&mut self){let _=self.0.kill();let _=self.0.wait();}}
#[derive(Clone, Serialize)]
pub struct ScoreFile {
    pub name: String,
    pub data: String,
}
#[derive(Clone, Serialize)]
pub struct JobStatus {
    pub id: String,
    pub state: String,
    pub progress: f64,
    pub message: String,
    pub scores: Vec<ScoreFile>,
    pub diagnostic: String,
}
struct Job {
    status: Mutex<JobStatus>,
    cancel: AtomicBool,
}
#[derive(Clone, Serialize)]
pub struct BridgeInfo {
    pub url: String,
    pub token: String,
}
pub struct OmrManager {
    engine: PathBuf,
    job: Mutex<Option<Arc<Job>>>,
    bridge: Mutex<Option<BridgeInfo>>,
}
fn validate(name: &str, data: &[u8], pages: &[u32]) -> Result<&'static str, String> {
    if data.is_empty() || data.len() > MAX_FILE {
        return Err("琴譜檔案上限 32 MB，且不能為空".into());
    }
    if pages.is_empty() || pages.len() > 20 || pages.iter().any(|p| *p == 0 || *p > 500) {
        return Err("每次請選取 1～20 頁，頁碼範圍 1～500".into());
    }
    let ext = name.rsplit('.').next().unwrap_or("").to_lowercase();
    match ext.as_str() {
        "pdf" if data.starts_with(b"%PDF-") => Ok("pdf"),
        "png" if data.starts_with(b"\x89PNG\r\n\x1a\n") => Ok("png"),
        "jpg" | "jpeg" if data.starts_with(b"\xff\xd8\xff") => Ok("jpg"),
        _ => Err("請使用有效的 PDF、JPG 或 PNG 琴譜".into()),
    }
}
impl OmrManager {
    pub fn new(engine: PathBuf) -> Arc<Self> {
        Arc::new(Self {
            engine,
            job: Mutex::new(None),
            bridge: Mutex::new(None),
        })
    }
    pub fn available(&self) -> bool {
        self.engine.is_file()
    }
    pub fn start(
        self: &Arc<Self>,
        name: &str,
        data: Vec<u8>,
        mut pages: Vec<u32>,
    ) -> Result<String, String> {
        let ext = validate(name, &data, &pages)?;
        if !self.available() {
            return Err("找不到隨附的 Audiveris 引擎，請重新建置或使用完整 Keylight App".into());
        }
        pages.sort_unstable();
        pages.dedup();
        let mut current = self.job.lock().map_err(|_| "辨識狀態鎖定失敗")?;
        if let Some(j) = current.as_ref() {
            if j.status.lock().unwrap().state == "running" {
                return Err("另一個辨識工作仍在進行，請先取消或等候完成".into());
            }
        }
        let id = Uuid::new_v4().simple().to_string();
        let job = Arc::new(Job {
            status: Mutex::new(JobStatus {
                id: id.clone(),
                state: "running".into(),
                progress: 0.,
                message: "準備琴譜辨識…".into(),
                scores: vec![],
                diagnostic: String::new(),
            }),
            cancel: AtomicBool::new(false),
        });
        *current = Some(job.clone());
        let engine = self.engine.clone();
        thread::spawn(move || {
            let folder = std::env::temp_dir()
                .join(format!("keylight-omr-{}", job.status.lock().unwrap().id));
            let result = (|| -> Result<Vec<ScoreFile>, String> {
                fs::create_dir(&folder).map_err(|e| format!("無法建立暫存目錄：{e}"))?;
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    fs::set_permissions(&folder, fs::Permissions::from_mode(0o700))
                        .map_err(|e| e.to_string())?;
                }
                let input = folder.join(format!("score.{ext}"));
                fs::write(&input, data).map_err(|e| e.to_string())?;
                let log = folder.join("engine.log");
                let out = fs::File::create(&log).map_err(|e| e.to_string())?;
                let tessdata = engine.ancestors().nth(4).unwrap().to_path_buf();
                let mut cmd = Command::new(engine);
                cmd.env("TESSDATA_PREFIX", tessdata);
                cmd.env("JAVA_TOOL_OPTIONS", "-Xmx1500m -Djava.awt.headless=true")
                    .arg("-batch")
                    .arg("-transcribe")
                    .arg("-export")
                    .arg("-output")
                    .arg(&folder)
                    .arg("-sheets");
                for page in &pages {
                    cmd.arg(page.to_string());
                }
                let mut process = Running(cmd
                    .arg("--")
                    .arg(&input)
                    .stdin(Stdio::null())
                    .stdout(Stdio::from(out.try_clone().map_err(|e| e.to_string())?))
                    .stderr(Stdio::from(out))
                    .spawn()
                    .map_err(|e| format!("無法啟動辨識引擎：{e}"))?);
                let began = Instant::now();
                let mut latest = 0.;
                let steps = [
                    "LOAD",
                    "BINARY",
                    "SCALE",
                    "GRID",
                    "HEADERS",
                    "STEM_SEEDS",
                    "BEAMS",
                    "LEDGERS",
                    "HEADS",
                    "STEMS",
                    "REDUCTION",
                    "CUE_BEAMS",
                    "TEXTS",
                    "MEASURES",
                    "CHORDS",
                    "CURVES",
                    "SYMBOLS",
                    "LINKS",
                    "RHYTHMS",
                    "PAGE",
                ];
                loop {
                    if job.cancel.load(Ordering::Relaxed)
                        || began.elapsed() > Duration::from_secs(600)
                    {
                        let _ = process.kill();
                        let _ = process.wait();
                        return Err(if job.cancel.load(Ordering::Relaxed) {
                            "已取消辨識"
                        } else {
                            "辨識超過 10 分鐘，請縮小頁數或提高掃描品質"
                        }
                        .into());
                    }
                    if let Some(status) = process.try_wait().map_err(|e| e.to_string())? {
                        if !status.success() {
                            let text = fs::read_to_string(&log).unwrap_or_default();
                            return Err(engine_error(&text));
                        }
                        break;
                    }
                    if let Ok(bytes) = fs::read(&log) {
                        if bytes.len() > 12_000_000 {
                            let _ = process.kill();
                            let _ = process.wait();
                            return Err("辨識訊息過多，請換一份清楚的琴譜".into());
                        }
                        let log_text = String::from_utf8_lossy(&bytes);
                        let completed = log_text
                            .lines()
                            .filter(|line| {
                                line.contains("StepMonitoring")
                                    && line
                                        .rsplit('|')
                                        .next()
                                        .is_some_and(|s| steps.contains(&s.trim()))
                            })
                            .count();
                        latest = f64::max(
                            latest,
                            (completed as f64 / (pages.len() * steps.len()) as f64).min(0.96),
                        );
                    }
                    {
                        let mut s = job.status.lock().unwrap();
                        s.progress = latest;
                        s.message = "正在分析五線譜、音符與節奏…".into();
                    }
                    thread::sleep(Duration::from_millis(200));
                }
                if job.cancel.load(Ordering::Relaxed) {
                    return Err("已取消辨識".into());
                }
                let mut files = fs::read_dir(&folder)
                    .map_err(|e| e.to_string())?
                    .filter_map(Result::ok)
                    .map(|e| e.path())
                    .filter(|p| {
                        matches!(
                            p.extension().and_then(|e| e.to_str()),
                            Some("mxl" | "musicxml" | "xml")
                        )
                    })
                    .collect::<Vec<_>>();
                files.sort();
                if files.is_empty() {
                    return Err("沒有辨識到可輸出的樂譜，請使用清晰、端正的印刷五線譜".into());
                }
                if files.len() > 16 {
                    return Err("辨識結果樂章過多，請分批選頁".into());
                }
                let mut total = 0;
                let mut scores = vec![];
                for path in files {
                    let size = fs::metadata(&path).map_err(|e| e.to_string())?.len();
                    total += size;
                    if total > 10_000_000 {
                        return Err("辨識輸出超過 10 MB，請縮小範圍".into());
                    }
                    scores.push(ScoreFile {
                        name: path.file_name().unwrap().to_string_lossy().to_string(),
                        data: STANDARD.encode(fs::read(path).map_err(|e| e.to_string())?),
                    });
                }
                Ok(scores)
            })();
            let log = fs::read_to_string(folder.join("engine.log")).unwrap_or_default();
            let diagnostic = log.lines()
                .filter(|l| l.contains("WARN") || l.contains("ERROR") || l.contains("Exception") || l.contains("Caused by:"))
                .rev().take(12).collect::<Vec<_>>().into_iter().rev()
                .collect::<Vec<_>>().join("\n")
                .replace(&folder.to_string_lossy().to_string(), "[暫存目錄]");
            let _ = fs::remove_dir_all(folder);
            let mut s = job.status.lock().unwrap();
            match result {
                Ok(scores) => {
                    s.state = "done".into();
                    s.progress = 1.;
                    s.message = "辨識完成，請校正結果".into();
                    s.scores = scores;
                }
                Err(message) => {
                    s.diagnostic = diagnostic.chars().take(3000).collect();
                    s.state = if job.cancel.load(Ordering::Relaxed) {
                        "cancelled"
                    } else {
                        "error"
                    }
                    .into();
                    s.message = message;
                }
            }
        });
        Ok(id)
    }
    pub fn status(&self, id: &str) -> Result<JobStatus, String> {
        let lock = self.job.lock().map_err(|_| "狀態鎖定失敗")?;
        let j = lock.as_ref().ok_or("找不到辨識工作")?;
        let s = j.status.lock().map_err(|_| "工作鎖定失敗")?;
        if s.id != id {
            return Err("找不到辨識工作".into());
        }
        Ok(s.clone())
    }
    pub fn cancel(&self, id: &str) -> Result<(), String> {
        let lock = self.job.lock().map_err(|_| "狀態鎖定失敗")?;
        let j = lock.as_ref().ok_or("找不到辨識工作")?;
        if j.status.lock().unwrap().id != id {
            return Err("找不到辨識工作".into());
        }
        j.cancel.store(true, Ordering::Relaxed);
        Ok(())
    }
    pub fn shutdown(&self) {
        if let Ok(lock) = self.job.lock() {
            if let Some(j) = lock.as_ref() {
                j.cancel.store(true, Ordering::Relaxed);
            }
        }
    }
    pub fn bridge(self: &Arc<Self>) -> Result<BridgeInfo, String> {
        let mut existing = self.bridge.lock().map_err(|_| "連線鎖定失敗")?;
        if let Some(info) = existing.as_ref() {
            return Ok(info.clone());
        }
        let server =
            Server::http("127.0.0.1:8767").map_err(|e| format!("無法啟動本機連線：{e}"))?;
        let info = BridgeInfo {
            url: "http://127.0.0.1:8767".into(),
            token: format!("{}{}", Uuid::new_v4().simple(), Uuid::new_v4().simple()),
        };
        *existing = Some(info.clone());
        let service = self.clone();
        let token = info.token.clone();
        thread::spawn(move || {
            for mut request in server.incoming_requests() {
                let get = |key: &'static str| {
                    request
                        .headers()
                        .iter()
                        .find(|h| h.field.equiv(key))
                        .map(|h| h.value.as_str().to_string())
                        .unwrap_or_default()
                };
                let origin = get("Origin");
                let host = get("Host");
                let authorization = get("Authorization");
                let name = get("X-Keylight-Name");
                let page_header = get("X-Keylight-Pages");
                let path = request.url().to_string();
                let method = request.method().clone();
                let result = (|| -> Result<serde_json::Value, (u16, String)> {
                    if host != "127.0.0.1:8767" {
                        return Err((403, "僅接受本機位址".into()));
                    }
                    if method == Method::Options {
                        return Ok(serde_json::json!({}));
                    }
                    if authorization != format!("Bearer {token}") {
                        return Err((401, "配對碼不正確，請從本機 App 複製目前配對碼".into()));
                    }
                    match (method.as_str(), path.as_str()) {
                        ("GET", "/health") => Ok(
                            serde_json::json!({"available":service.available(),"engine":"Audiveris 5.11.0"}),
                        ),
                        ("POST", "/jobs") => {
                            if request.body_length().unwrap_or(MAX_FILE + 1) > MAX_FILE {
                                return Err((413, "琴譜檔案上限 32 MB".into()));
                            }
                            let mut data = vec![];
                            request
                                .as_reader()
                                .take(MAX_FILE as u64 + 1)
                                .read_to_end(&mut data)
                                .map_err(|e| (400, e.to_string()))?;
                            let pages = page_header
                                .split(',')
                                .map(str::parse)
                                .collect::<Result<Vec<u32>, _>>()
                                .map_err(|_| (400, "頁碼錯誤".into()))?;
                            let id = service.start(&name, data, pages).map_err(|e| (400, e))?;
                            Ok(serde_json::json!({"id":id}))
                        }
                        _ => {
                            let segments = path.split('/').collect::<Vec<_>>();
                            if segments.len() >= 3
                                && segments[1] == "jobs"
                                && segments[2].len() == 32
                            {
                                if method == Method::Get && segments.len() == 3 {
                                    return service
                                        .status(segments[2])
                                        .map(|s| serde_json::to_value(s).unwrap())
                                        .map_err(|e| (404, e));
                                }
                                if method == Method::Post
                                    && segments.len() == 4
                                    && segments[3] == "cancel"
                                {
                                    service.cancel(segments[2]).map_err(|e| (404, e))?;
                                    return Ok(serde_json::json!({}));
                                }
                            }
                            Err((404, "找不到此操作".into()))
                        }
                    }
                })();
                let (code, value) = match result {
                    Ok(v) => (200, v),
                    Err((code, error)) => (code, serde_json::json!({"error":error})),
                };
                let mut response =
                    Response::from_string(value.to_string()).with_status_code(StatusCode(code));
                for (key, value) in [
                    ("Content-Type", "application/json"),
                    ("Cache-Control", "no-store"),
                    (
                        "Access-Control-Allow-Origin",
                        if origin.is_empty() { "null" } else { &origin },
                    ),
                    (
                        "Access-Control-Allow-Headers",
                        "Authorization,Content-Type,X-Keylight-Name,X-Keylight-Pages",
                    ),
                    ("Access-Control-Allow-Methods", "GET,POST,OPTIONS"),
                    ("Access-Control-Allow-Private-Network", "true"),
                    ("Vary", "Origin"),
                ] {
                    if let Ok(header) = Header::from_bytes(key, value) {
                        response.add_header(header);
                    }
                }
                let _ = request.respond(response);
            }
        });
        Ok(info)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn recognition_errors_explain_low_resolution_and_memory() {
        assert!(engine_error("With a too low interline value of 3 pixels").contains("解析度太低"));
        assert!(engine_error("java.lang.OutOfMemoryError: Java heap space").contains("記憶體不足"));
        assert!(engine_error("No staves found").contains("五線譜"));
    }
    #[test]
    fn documents_and_pages_are_bounded() {
        assert!(validate("score.pdf", b"%PDF-1.7", &[1, 2]).is_ok());
        assert!(validate("evil.pdf", b"not pdf", &[1]).is_err());
        assert!(validate("score.png", b"\x89PNG\r\n\x1a\n", &[0]).is_err());
        assert!(validate("score.pdf", b"%PDF-1.7", &vec![1; 21]).is_err());
        assert!(validate("score.pdf", &vec![0; MAX_FILE + 1], &[1]).is_err());
    }
}
