//! Optional command-line companion for the static web UI.
#[path = "../omr.rs"]
mod omr;
fn main() {
    let engine = std::env::current_exe()
        .ok()
        .and_then(|p| {
            p.parent()
                .map(|p| p.join("../Resources/omr/Audiveris.app/Contents/MacOS/Audiveris"))
        })
        .filter(|p| p.is_file())
        .unwrap_or_else(|| {
            std::path::PathBuf::from(concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/../vendor/omr/Audiveris.app/Contents/MacOS/Audiveris"
            ))
        });
    let manager = omr::OmrManager::new(engine);
    if !manager.available() {
        eprintln!("Offline Audiveris engine is missing");
        std::process::exit(1);
    }
    let info = manager
        .bridge()
        .expect("Unable to start loopback companion");
    println!("{}", serde_json::to_string(&info).unwrap());
    loop {
        std::thread::park();
    }
}
