// KR-01 DESK: the Rust shell. The window, the native side and a few commands; the device itself
// (rendered panels + live content) is in ui/.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{Manager, WebviewWindow};

/// The window size (logical px) before full screen, so leaving full screen returns to it.
static LAST_W: AtomicU32 = AtomicU32::new(1280);
static LAST_H: AtomicU32 = AtomicU32::new(800);
static LAST_SAVE_MS: AtomicU64 = AtomicU64::new(0);
const MIN_W: f64 = 920.0;
const MIN_H: f64 = 620.0;
const DEFAULT_W: f64 = 1280.0;
const DEFAULT_H: f64 = 800.0;

#[derive(serde::Serialize, serde::Deserialize)]
struct WindowState {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
    maximized: bool,
}

fn state_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_local_data_dir().ok().map(|d| d.join("window_state.json"))
}

fn save_window_state(app: &tauri::AppHandle, w: &WebviewWindow) {
    if w.is_minimized().unwrap_or(false) || w.is_fullscreen().unwrap_or(false) {
        return;
    }
    let Some(path) = state_path(app) else { return };
    let maximized = w.is_maximized().unwrap_or(false);
    let mut prev: Option<WindowState> = std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok());
    let st = if maximized {
        WindowState {
            x: prev.as_ref().map(|p| p.x).unwrap_or(100.0),
            y: prev.as_ref().map(|p| p.y).unwrap_or(100.0),
            w: prev.as_ref().map(|p| p.w).unwrap_or(LAST_W.load(Ordering::Relaxed) as f64),
            h: prev.as_ref().map(|p| p.h).unwrap_or(LAST_H.load(Ordering::Relaxed) as f64),
            maximized: true,
        }
    } else {
        let Ok(sz) = w.inner_size() else { return };
        let Ok(pos) = w.outer_position() else { return };
        let Ok(sf) = w.scale_factor() else { return };
        if sf <= 0.0 { return; }
        let lw = (sz.width as f64 / sf).round();
        let lh = (sz.height as f64 / sf).round();
        if lw < MIN_W || lh < MIN_H { return; }
        let lx = (pos.x as f64 / sf).round();
        let ly = (pos.y as f64 / sf).round();
        LAST_W.store(lw as u32, Ordering::Relaxed);
        LAST_H.store(lh as u32, Ordering::Relaxed);
        prev = Some(WindowState { x: lx, y: ly, w: lw, h: lh, maximized: false });
        prev.unwrap()
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(&st) {
        let _ = std::fs::write(&path, json);
    }
}

fn restore_window_state(app: &tauri::AppHandle, w: &WebviewWindow) {
    let Some(path) = state_path(app) else { return };
    let Ok(txt) = std::fs::read_to_string(&path) else { return };
    let Ok(st) = serde_json::from_str::<WindowState>(&txt) else { return };
    if !st.w.is_finite() || !st.h.is_finite() || !st.x.is_finite() || !st.y.is_finite() {
        return;
    }
    let (max_w, max_h) = fit_bounds(w);
    let lw = st.w.max(MIN_W).min(max_w.max(MIN_W));
    let lh = st.h.max(MIN_H).min(max_h.max(MIN_H));
    LAST_W.store(lw as u32, Ordering::Relaxed);
    LAST_H.store(lh as u32, Ordering::Relaxed);
    size_to(w, lw, lh);

    let mut on_screen = false;
    if let Ok(monitors) = w.available_monitors() {
        for m in monitors {
            let sf = m.scale_factor();
            if sf <= 0.0 { continue; }
            let wa = m.work_area();
            let ax = wa.position.x as f64 / sf;
            let ay = wa.position.y as f64 / sf;
            let aw = wa.size.width as f64 / sf;
            let ah = wa.size.height as f64 / sf;
            let overlap_x = (st.x + lw).min(ax + aw) - st.x.max(ax);
            let overlap_y = (st.y + lh).min(ay + ah) - st.y.max(ay);
            if overlap_x >= 120.0 && overlap_y >= 120.0 {
                on_screen = true;
                break;
            }
        }
    }
    if on_screen {
        let _ = w.set_position(tauri::LogicalPosition::new(st.x, st.y));
    } else {
        let _ = w.center();
    }
    if st.maximized {
        let _ = w.maximize();
    }
}

/// Resize to a width and height; the window can be dragged freely, never below MIN_W x MIN_H.
fn size_to(window: &WebviewWindow, w: f64, h: f64) {
    let _ = window.set_max_size(None::<tauri::LogicalSize<f64>>);
    let _ = window.set_min_size(Some(tauri::LogicalSize::new(MIN_W, MIN_H)));
    let _ = window.set_size(tauri::LogicalSize::new(w.max(MIN_W), h.max(MIN_H)));
}

/// Window keys drawn on the app header (the window has no system title bar).
#[tauri::command]
fn window_action(window: WebviewWindow, action: String) {
    let _ = match action.as_str() {
        "minimize" => window.minimize(),
        "maximize" => {
            if window.is_fullscreen().unwrap_or(false) {
                let r = window.set_fullscreen(false);
                size_to(&window, LAST_W.load(Ordering::Relaxed) as f64, LAST_H.load(Ordering::Relaxed) as f64);
                r
            } else if window.is_maximized().unwrap_or(false) {
                window.unmaximize()
            } else {
                window.maximize()
            }
        }
        "fullscreen" => {
            let on = window.is_fullscreen().unwrap_or(false);
            if on {
                let r = window.set_fullscreen(false);
                size_to(&window, LAST_W.load(Ordering::Relaxed) as f64, LAST_H.load(Ordering::Relaxed) as f64);
                r
            } else {
                if !window.is_maximized().unwrap_or(false) {
                    if let (Ok(sz), Ok(sf)) = (window.inner_size(), window.scale_factor()) {
                        LAST_W.store((sz.width as f64 / sf).round() as u32, Ordering::Relaxed);
                        LAST_H.store((sz.height as f64 / sf).round() as u32, Ordering::Relaxed);
                    }
                }
                let _ = window.set_min_size(None::<tauri::LogicalSize<f64>>);
                let _ = window.set_max_size(None::<tauri::LogicalSize<f64>>);
                window.set_fullscreen(true)
            }
        }
        "hide" => window.hide(),
        "close" => window.close(),
        _ => Ok(()),
    };
}

/// Resizing from the edges: the window has no frame, so the page has thin edge zones that hand the drag to the OS.
#[tauri::command]
fn start_resize(window: WebviewWindow, dir: String) {
    // the sizing loop has to start on the window's own thread
    #[cfg(windows)]
    if let Ok(h) = window.hwnd() {
        let hw = h.0 as isize;
        let _ = window.run_on_main_thread(move || native::resize_drag(hw, &dir));
    }    #[cfg(not(windows))]
    {
        use tauri_runtime::ResizeDirection as R;
        let d = match dir.as_str() {
            "n" => R::North, "s" => R::South, "e" => R::East, "w" => R::West,
            "ne" => R::NorthEast, "nw" => R::NorthWest, "se" => R::SouthEast, _ => R::SouthWest,
        };
        let _ = window.as_ref().window().start_resize_dragging(d);
    }
}

/* ───────────── Kawaii ID: the same round trip as the phone app, but inside a small login window of the app.
 * radio.kawaii.uz/auth/start?s=<state> -> id.kawaii.uz (Telegram login, cookie on .kawaii.uz) -> /auth/done, whose
 * page tries to open intent://auth?t=krs_…&s=<state> (made for Android; desktop browsers ignore it, which is why
 * the browser round trip got stuck on "Salom!"). The login window catches that link itself, keeps the token and
 * closes. A kawaii://auth link (from a browser, through the registered scheme) is still accepted too. */
const CLOUD: &str = "https://radio.kawaii.uz";
static KID: Mutex<Option<String>> = Mutex::new(None);
static KID_STATE: Mutex<Option<String>> = Mutex::new(None);
const KID_WIN: &str = "kid-auth";

/// Keep the token if the state is ours. True when it was taken.
fn kid_accept(t: Option<String>, s: Option<String>) -> bool {
    if let (Some(t), Some(s)) = (t, s) {
        if t.starts_with("krs_") && KID_STATE.lock().unwrap().as_deref() == Some(s.as_str()) {
            *KID.lock().unwrap() = Some(t);
            return true;
        }
    }
    false
}

/// t / s from the query of an auth link (intent://auth?…#Intent;…, kawaii://auth?…, https://…/__desk_auth?…).
fn kid_pairs(u: &tauri::Url) -> (Option<String>, Option<String>) {
    let (mut t, mut s) = (None, None);
    for (k, v) in u.query_pairs() {
        if k == "t" { t = Some(v.to_string()); }
        if k == "s" { s = Some(v.to_string()); }
    }
    (t, s)
}

/// A kawaii://auth?t=…&s=… link from the browser.
fn kid_link(arg: &str) {
    let Ok(u) = arg.parse::<tauri::Url>() else { return };
    if u.scheme() != "kawaii" || u.host_str() != Some("auth") { return; }
    let (t, s) = kid_pairs(&u);
    kid_accept(t, s);
}

/// Register the kawaii:// scheme for this user (no admin rights), pointing at this exe.
#[cfg(windows)]
fn register_scheme() {
    use std::os::windows::process::CommandExt;
    let Ok(exe) = std::env::current_exe() else { return };
    let cmd = format!("\"{}\" \"%1\"", exe.display());
    let base = r"HKCU\Software\Classes\kawaii";
    for args in [
        vec!["add", base, "/ve", "/d", "URL:Kawaii Radio", "/f"],
        vec!["add", base, "/v", "URL Protocol", "/d", "", "/f"],
        vec!["add", &format!(r"{base}\shell\open\command"), "/ve", "/d", &cmd, "/f"],
    ] {
        let _ = std::process::Command::new("reg").args(&args).creation_flags(0x0800_0000).status();
    }
}

/// Open a link in the user's default browser / app (Telegram links open the Telegram app).
fn open_external(url: &str) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).creation_flags(0x0800_0000).spawn();
    }
    #[cfg(not(windows))]
    {
        let _ = std::process::Command::new("xdg-open").arg(url).spawn();
    }
}

/// On /auth/done: send the intent:// link of the page to an address the login window catches (in case the
/// webview does not report intent:// navigations).
const KID_SCRIPT: &str = r#"(function () {
  if (location.hostname !== 'radio.kawaii.uz' || location.pathname.indexOf('/auth/done') !== 0) return;
  var done = false;
  function go() {
    if (done) return true;
    var a = document.querySelector('a[href^="intent:"], a[href^="kawaii:"]');
    if (!a) return false;
    var h = a.getAttribute('href'), i = h.indexOf('?');
    if (i < 0) return false;
    done = true;
    location.replace('https://radio.kawaii.uz/__desk_auth?' + h.slice(i + 1).split('#')[0]);
    return true;
  }
  function start() { if (!go()) { var n = 0, t = setInterval(function () { if (go() || ++n > 50) clearInterval(t); }, 100); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();"#;

/// Open the sign-in in a small window of the app (async: creating a window in a sync command deadlocks on Windows).
#[tauri::command]
async fn kid_login(app: tauri::AppHandle, state: String) -> Result<(), String> {
    if state.len() < 16 || state.len() > 64 || !state.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
        return Err("bad state".into());
    }
    *KID_STATE.lock().unwrap() = Some(state.clone());
    if let Some(old) = app.get_webview_window(KID_WIN) { let _ = old.destroy(); }
    let url: tauri::Url = format!("{CLOUD}/auth/start?s={state}").parse().map_err(|e| format!("{e}"))?;
    let nav_app = app.clone();
    let b = tauri::WebviewWindowBuilder::new(&app, KID_WIN, tauri::WebviewUrl::External(url))
        .title("Kawaii ID · Kirish")
        .inner_size(480.0, 720.0)
        .min_inner_size(380.0, 520.0)
        .center()
        .resizable(true)
        .focused(true)
        .initialization_script(KID_SCRIPT)
        // target=_blank links (the Telegram button) open in the Telegram app / browser; the page keeps waiting
        .on_new_window(|u, _| { open_external(u.as_str()); tauri::webview::NewWindowResponse::Deny })
        .on_navigation(move |u| {
            let auth = matches!(u.scheme(), "intent" | "kawaii") && u.host_str() == Some("auth")
                || (u.host_str() == Some("radio.kawaii.uz") && u.path() == "/__desk_auth");
            if auth {
                let (t, s) = kid_pairs(u);
                if kid_accept(t, s) {
                    // close outside the webview's navigation callback
                    let a = nav_app.clone();
                    std::thread::spawn(move || {
                        std::thread::sleep(std::time::Duration::from_millis(60));
                        if let Some(w) = a.get_webview_window(KID_WIN) { let _ = w.close(); }
                        if let Some(w) = a.get_webview_window("main") { let _ = w.unminimize(); let _ = w.set_focus(); }
                    });
                }
                return false;
            }
            // Telegram links in the same window: hand them to the Telegram app
            if u.scheme() == "tg" || u.host_str() == Some("t.me") || u.host_str() == Some("telegram.me") {
                open_external(u.as_str());
                return false;
            }
            matches!(u.scheme(), "http" | "https" | "about" | "data" | "blob")
        });
    b.build().map_err(|e| format!("{e}"))?;
    Ok(())
}

/// The token brought back by the login window (once).
#[tauri::command]
fn kid_take() -> Option<String> {
    KID.lock().unwrap().take()
}

/// Is the login window still open (the user may close it without signing in).
#[tauri::command]
fn kid_open(app: tauri::AppHandle) -> bool {
    app.get_webview_window(KID_WIN).is_some()
}

/// Account and listening calls, made from here (no CORS): /auth/me, /auth/logout, /auth/sync, /chat/play.
#[tauri::command]
async fn kid_api(path: String, token: String, uid: String, key: String, body: Option<String>) -> Result<(u16, String), String> {
    let (post, is_json) = match path.as_str() {
        "/auth/me" => (false, false),
        "/auth/logout" => (true, false),
        "/auth/sync" => (body.is_some(), true),
        "/chat/play" => (true, true),
        _ => return Err("not allowed".into()),
    };
    tauri::async_runtime::spawn_blocking(move || {
        let tls = native_tls::TlsConnector::new().map_err(|e| format!("{e}"))?;
        let agent = ureq::AgentBuilder::new().tls_connector(Arc::new(tls)).timeout(std::time::Duration::from_secs(15)).build();
        let url = format!("{CLOUD}{path}");
        let mut req = if post { agent.post(&url) } else { agent.get(&url) }
            .set("X-Chat-Uid", &uid)
            .set("X-Chat-Key", &key)
            .set("User-Agent", "KawaiiRadioDesk");
        if !token.is_empty() {
            req = req.set("Authorization", &format!("Bearer {token}"));
        }
        if is_json {
            req = req.set("Content-Type", "application/json");
        }
        let payload = body.unwrap_or_default();
        let res = if post { req.send_string(&payload) } else { req.call() };
        match res {
            Ok(r) => { let st = r.status(); Ok((st, r.into_string().unwrap_or_default())) }
            Err(ureq::Error::Status(st, r)) => Ok((st, r.into_string().unwrap_or_default())),
            Err(e) => Err(format!("{e}")),
        }
    })
    .await
    .map_err(|e| format!("{e}"))?
}

/// The public Kawaii ID profile (LEVEL / XP / season RANK): https://id.kawaii.uz/api/v1/u/{username}.
#[tauri::command]
async fn kid_public(username: String) -> Result<(u16, String), String> {
    if username.is_empty() || username.len() > 64 || !username.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-') {
        return Err("bad username".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let tls = native_tls::TlsConnector::new().map_err(|e| format!("{e}"))?;
        let agent = ureq::AgentBuilder::new().tls_connector(Arc::new(tls)).timeout(std::time::Duration::from_secs(15)).build();
        match agent.get(&format!("https://id.kawaii.uz/api/v1/u/{username}")).set("User-Agent", "KawaiiRadioDesk").call() {
            Ok(r) => { let st = r.status(); Ok((st, r.into_string().unwrap_or_default())) }
            Err(ureq::Error::Status(st, r)) => Ok((st, r.into_string().unwrap_or_default())),
            Err(e) => Err(format!("{e}")),
        }
    })
    .await
    .map_err(|e| format!("{e}"))?
}

/* ───────── updates: dist/latest.json in the GitHub repo, the installer signed with our updater key */

/// Is there a newer version? Some({version, notes}) or None.
#[tauri::command]
async fn update_check(app: tauri::AppHandle) -> Result<Option<serde_json::Value>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let up = app.updater().map_err(|e| format!("{e}"))?;
    match up.check().await.map_err(|e| format!("{e}"))? {
        Some(u) => Ok(Some(serde_json::json!({ "version": u.version, "current": u.current_version, "notes": u.body.clone().unwrap_or_default() }))),
        None => Ok(None),
    }
}

/// Download, verify the signature, install (the passive NSIS installer) and start the new version.
#[tauri::command]
async fn update_install(app: tauri::AppHandle, window: WebviewWindow) -> Result<(), String> {
    use tauri::Emitter;
    use tauri_plugin_updater::UpdaterExt;
    let up = app.updater().map_err(|e| format!("{e}"))?;
    let Some(u) = up.check().await.map_err(|e| format!("{e}"))? else { return Ok(()) };
    let mut got: u64 = 0;
    let w = window.clone();
    u.download_and_install(
        move |chunk, total| {
            got += chunk as u64;
            let _ = w.emit("update-progress", serde_json::json!({ "got": got, "total": total.unwrap_or(0) }));
        },
        || {},
    )
    .await
    .map_err(|e| format!("{e}"))?;
    app.restart();
}

/// Lets the device be dragged by its chassis. Runs Windows' own move loop on the window's thread with the real
/// cursor position, so Aero Snap (edges, corners, the Snap Layouts bar at the top) works like on a normal window.
#[tauri::command]
fn start_drag(window: WebviewWindow) {
    #[cfg(windows)]
    {
        if let Ok(h) = window.hwnd() {
            let hw = h.0 as isize;
            let _ = window.run_on_main_thread(move || native::drag_window(hw));
        }
    }
    #[cfg(not(windows))]
    {
        let _ = window.start_dragging();
    }
}

/// Open an external http(s) URL in the user's default browser.
#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("invalid url".into());
    }
    open_external(&url);
    Ok(())
}

/// Detect user's approximate location by IP and fetch current weather from Open-Meteo.
#[tauri::command]
async fn get_weather() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let tls = native_tls::TlsConnector::new().map_err(|e| format!("{e}"))?;
        let agent = ureq::AgentBuilder::new()
            .tls_connector(Arc::new(tls))
            .timeout(std::time::Duration::from_secs(8))
            .build();

        let mut lat = 41.3111_f64;
        let mut lon = 69.2797_f64;
        let mut city = String::from("Toshkent");

        if let Ok(r) = agent.get("https://ipwho.is/").set("User-Agent", "KawaiiRadioDesk").call() {
            if let Ok(v) = r.into_json::<serde_json::Value>() {
                if v["success"].as_bool() == Some(true) {
                    if let (Some(la), Some(lo)) = (v["latitude"].as_f64(), v["longitude"].as_f64()) {
                        lat = la;
                        lon = lo;
                        if let Some(c) = v["city"].as_str().filter(|s| !s.is_empty()) {
                            city = c.to_string();
                        }
                    }
                }
            }
        } else if let Ok(r) = agent.get("https://get.geojs.io/v1/ip/geo.json").set("User-Agent", "KawaiiRadioDesk").call() {
            if let Ok(v) = r.into_json::<serde_json::Value>() {
                if let (Some(la), Some(lo)) = (
                    v["latitude"].as_str().and_then(|s| s.parse::<f64>().ok()),
                    v["longitude"].as_str().and_then(|s| s.parse::<f64>().ok()),
                ) {
                    lat = la;
                    lon = lo;
                    if let Some(c) = v["city"].as_str().filter(|s| !s.is_empty()) {
                        city = c.to_string();
                    }
                }
            }
        }

        let url = format!(
            "https://api.open-meteo.com/v1/forecast?latitude={lat:.4}&longitude={lon:.4}&current=temperature_2m,weather_code,is_day,cloud_cover&timezone=auto"
        );
        let r = agent.get(&url).set("User-Agent", "KawaiiRadioDesk").call().map_err(|e| format!("{e}"))?;
        let w: serde_json::Value = r.into_json().map_err(|e| format!("{e}"))?;
        let cur = &w["current"];
        let temp = cur["temperature_2m"].as_f64().unwrap_or(0.0);
        let code = cur["weather_code"].as_i64().unwrap_or(0);
        let is_day = cur["is_day"].as_i64().unwrap_or(1) == 1;
        let kind = match code {
            0 | 1 => "clear",
            2 | 3 => "cloudy",
            45 | 48 => "fog",
            51..=67 | 80..=82 => "rain",
            71..=77 | 85..=86 => "snow",
            95..=99 => "storm",
            _ => "clear",
        };
        Ok(serde_json::json!({
            "city": city,
            "temp": temp,
            "code": code,
            "isDay": is_day,
            "kind": kind
        }))
    })
    .await
    .map_err(|e| format!("{e}"))?
}

/// Window size preset or custom dimensions.
#[tauri::command]
fn set_size(window: WebviewWindow, size: String) -> String {
    let (want_w, want_h): (f64, f64) = match size.as_str() {
        "s" => (960.0, 640.0),
        "m" => (1280.0, 800.0),
        "l" => (1440.0, 900.0),
        "xl" => (1720.0, 1000.0),
        _ => (DEFAULT_W, DEFAULT_H),
    };
    let (max_w, max_h) = fit_bounds(&window);
    let w = want_w.max(MIN_W).min(max_w.max(MIN_W));
    let h = want_h.max(MIN_H).min(max_h.max(MIN_H));
    let _ = window.set_fullscreen(false);
    if window.is_maximized().unwrap_or(false) { let _ = window.unmaximize(); }
    LAST_W.store(w as u32, Ordering::Relaxed);
    LAST_H.store(h as u32, Ordering::Relaxed);
    size_to(&window, w, h);
    if let Ok(Some(m)) = window.current_monitor() {
        let sf = m.scale_factor();
        let wa = m.work_area();
        let (ax, ay) = (wa.position.x as f64 / sf, wa.position.y as f64 / sf);
        let (aw, ah) = (wa.size.width as f64 / sf, wa.size.height as f64 / sf);
        let _ = window.set_position(tauri::LogicalPosition::new(ax + ((aw - w) / 2.0).max(0.0), ay + ((ah - h) / 2.0).max(0.0)));
    }
    format!("{}x{}", w as i32, h as i32)
}

/// The monitor's work area in logical px.
fn fit_bounds(window: &WebviewWindow) -> (f64, f64) {
    if let Ok(Some(m)) = window.current_monitor() {
        let sf = m.scale_factor();
        let sz = m.work_area().size;
        return ((sz.width as f64 / sf).floor(), (sz.height as f64 / sf).floor());
    }
    (1920.0, 1080.0)
}

#[tauri::command]
fn is_maximized(window: WebviewWindow) -> bool {
    window.is_maximized().unwrap_or(false) || window.is_fullscreen().unwrap_or(false)
}

/// Windows: Snap styles, Win11 rounded corners, and free resizing (no 16:9 aspect lock).
#[cfg(windows)]
mod native {
    use windows_sys::Win32::Foundation::{HWND, LPARAM, POINT};
    use windows_sys::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowLongPtrW, SetWindowLongPtrW, GWL_STYLE, WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_SYSMENU, WS_THICKFRAME,
    };

    /// Windows' own move loop from the cursor position: the same as grabbing a title bar (Snap included).
    pub fn drag_window(hwnd: isize) {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
        use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, PostMessageW, HTCAPTION, WM_NCLBUTTONDOWN};
        unsafe {
            let mut pt = POINT { x: 0, y: 0 };
            GetCursorPos(&mut pt);
            ReleaseCapture();
            let lp = ((pt.x as u16 as u32) | ((pt.y as u16 as u32) << 16)) as LPARAM;
            PostMessageW(hwnd as HWND, WM_NCLBUTTONDOWN, HTCAPTION as windows_sys::Win32::Foundation::WPARAM, lp);
        }
    }

    /// Hand a left-button drag on an edge to Windows' own sizing loop.
    pub fn resize_drag(hwnd: isize, dir: &str) {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::ReleaseCapture;
        use windows_sys::Win32::UI::WindowsAndMessaging::{
            GetCursorPos, PostMessageW, HTBOTTOM, HTBOTTOMLEFT, HTBOTTOMRIGHT, HTLEFT, HTRIGHT, HTTOP, HTTOPLEFT, HTTOPRIGHT,
            WM_NCLBUTTONDOWN,
        };
        let ht = match dir {
            "n" => HTTOP, "s" => HTBOTTOM, "e" => HTRIGHT, "w" => HTLEFT,
            "ne" => HTTOPRIGHT, "nw" => HTTOPLEFT, "se" => HTBOTTOMRIGHT, _ => HTBOTTOMLEFT,
        };
        unsafe {
            let mut pt = POINT { x: 0, y: 0 };
            GetCursorPos(&mut pt);
            ReleaseCapture();
            let lp = ((pt.x as u16 as u32) | ((pt.y as u16 as u32) << 16)) as LPARAM;
            PostMessageW(hwnd as HWND, WM_NCLBUTTONDOWN, ht as windows_sys::Win32::Foundation::WPARAM, lp);
        }
    }

    pub fn setup(hwnd: isize) {
        unsafe {
            let h = hwnd as HWND;
            let st = GetWindowLongPtrW(h, GWL_STYLE);
            SetWindowLongPtrW(h, GWL_STYLE, st | (WS_THICKFRAME | WS_MAXIMIZEBOX | WS_MINIMIZEBOX | WS_SYSMENU) as isize);
            let pref: i32 = DWMWCP_ROUND;
            DwmSetWindowAttribute(h, DWMWA_WINDOW_CORNER_PREFERENCE as u32, &pref as *const i32 as *const core::ffi::c_void, 4);
        }
    }
}

fn toggle_window(app: &tauri::AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        if w.is_visible().unwrap_or(true) && !w.is_minimized().unwrap_or(false) {
            let _ = w.hide();
        } else {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    }
}

fn main() {
    #[cfg(target_os = "linux")]
    {
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
    }
    #[cfg(windows)]
    register_scheme();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            for a in &argv { kid_link(a); }
            if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![window_action, start_drag, start_resize, is_maximized, set_size, open_external_url, get_weather, kid_login, kid_take, kid_open, kid_api, kid_public, update_check, update_install])
        .setup(|app| {
            use tauri::Emitter;
            use tauri::menu::{Menu, MenuItem};
            use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_shadow(true);
                #[cfg(windows)]
                if let Ok(h) = w.hwnd() {
                    native::setup(h.0 as isize);
                }
                restore_window_state(app.handle(), &w);
                let ah = app.handle().clone();
                let wc = w.clone();
                w.on_window_event(move |ev| match ev {
                    tauri::WindowEvent::CloseRequested { .. } => {
                        save_window_state(&ah, &wc);
                    }
                    tauri::WindowEvent::Resized(_) | tauri::WindowEvent::Moved(_) => {
                        let now = std::time::SystemTime::now()
                            .duration_since(std::time::UNIX_EPOCH)
                            .map(|d| d.as_millis() as u64)
                            .unwrap_or(0);
                        let prev = LAST_SAVE_MS.load(Ordering::Relaxed);
                        if now.saturating_sub(prev) >= 400 {
                            LAST_SAVE_MS.store(now, Ordering::Relaxed);
                            save_window_state(&ah, &wc);
                        }
                    }
                    _ => {}
                });
            }
            if let Ok(menu) = Menu::with_items(app, &[
                &MenuItem::with_id(app, "show", "Ochish / Yashirish", true, None::<&str>)?,
                &MenuItem::with_id(app, "toggle", "Ijro / Pauza", true, None::<&str>)?,
                &MenuItem::with_id(app, "next", "Keyingi qo'shiq", true, None::<&str>)?,
                &MenuItem::with_id(app, "quit", "Chiqish", true, None::<&str>)?,
            ]) {
                let mut builder = TrayIconBuilder::new()
                    .menu(&menu)
                    .tooltip("Kawaii Radio")
                    .show_menu_on_left_click(false)
                    .on_menu_event(|app, ev| match ev.id.as_ref() {
                        "show" => toggle_window(app),
                        "toggle" => { let _ = app.emit("tray-toggle", ()); }
                        "next" => { let _ = app.emit("tray-next", ()); }
                        "quit" => app.exit(0),
                        _ => {}
                    })
                    .on_tray_icon_event(|tray, ev| {
                        if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                            toggle_window(tray.app_handle());
                        }
                    });
                if let Some(icon) = app.default_window_icon() {
                    builder = builder.icon(icon.clone());
                }
                let _ = builder.build(app);
            }
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Kawaii Radio could not start");
}
