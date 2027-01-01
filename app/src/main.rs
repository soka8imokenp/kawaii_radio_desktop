// KR-01 DESK: the Rust shell. The window, the native side and a few commands; the device itself
// (rendered panels + live content) is in ui/.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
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
static KID_TOKEN: Mutex<Option<String>> = Mutex::new(None);
static KID_FRESH: AtomicBool = AtomicBool::new(false);
static KID_STATE: Mutex<Option<String>> = Mutex::new(None);
const KID_WIN: &str = "kid-auth";

fn valid_kid_token(t: &str) -> bool {
    t.starts_with("krs_") && t.len() >= 12 && t.len() <= 256 && !t.chars().any(|c| c.is_control() || c.is_whitespace())
}

fn kid_token_path(app: &tauri::AppHandle) -> Option<std::path::PathBuf> {
    app.path().app_local_data_dir().ok().map(|d| d.join("kid.bin"))
}

#[cfg(windows)]
fn dpapi_protect(plain: &[u8]) -> Option<Vec<u8>> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};
    unsafe {
        let mut inp = CRYPT_INTEGER_BLOB { cbData: plain.len() as u32, pbData: plain.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
        if CryptProtectData(&mut inp, std::ptr::null(), std::ptr::null(), std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out) == 0 {
            return None;
        }
        let slice = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(out.pbData as _);
        Some(slice)
    }
}

#[cfg(windows)]
fn dpapi_unprotect(enc: &[u8]) -> Option<Vec<u8>> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB};
    unsafe {
        let mut inp = CRYPT_INTEGER_BLOB { cbData: enc.len() as u32, pbData: enc.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB { cbData: 0, pbData: std::ptr::null_mut() };
        if CryptUnprotectData(&mut inp, std::ptr::null_mut(), std::ptr::null(), std::ptr::null(), std::ptr::null(), CRYPTPROTECT_UI_FORBIDDEN, &mut out) == 0 {
            return None;
        }
        let slice = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(out.pbData as _);
        Some(slice)
    }
}

fn save_kid_token(app: &tauri::AppHandle, tok: &str) {
    let Some(path) = kid_token_path(app) else { return };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    #[cfg(windows)]
    {
        if let Some(enc) = dpapi_protect(tok.as_bytes()) {
            let _ = std::fs::write(&path, enc);
        }
    }
    #[cfg(not(windows))]
    {
        use std::os::unix::fs::PermissionsExt;
        if std::fs::write(&path, tok.as_bytes()).is_ok() {
            let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        }
    }
}

fn load_kid_token(app: &tauri::AppHandle) {
    let Some(path) = kid_token_path(app) else { return };
    let Ok(raw) = std::fs::read(&path) else { return };
    #[cfg(windows)]
    let bytes = dpapi_unprotect(&raw);
    #[cfg(not(windows))]
    let bytes = Some(raw);
    if let Some(b) = bytes {
        if let Ok(tok) = String::from_utf8(b) {
            let tok = tok.trim().to_string();
            if valid_kid_token(&tok) {
                *KID_TOKEN.lock().unwrap() = Some(tok);
            }
        }
    }
}

fn clear_kid_token(app: &tauri::AppHandle) {
    *KID_TOKEN.lock().unwrap() = None;
    KID_FRESH.store(false, Ordering::SeqCst);
    if let Some(path) = kid_token_path(app) {
        let _ = std::fs::remove_file(path);
    }
}

/// Keep the token if the state is ours. True when it was taken.
fn kid_accept(app: &tauri::AppHandle, t: Option<String>, s: Option<String>) -> bool {
    if let (Some(t), Some(s)) = (t, s) {
        if valid_kid_token(&t) {
            let mut st = KID_STATE.lock().unwrap();
            if st.as_deref() == Some(s.as_str()) {
                *st = None;
                drop(st);
                save_kid_token(app, &t);
                *KID_TOKEN.lock().unwrap() = Some(t);
                KID_FRESH.store(true, Ordering::SeqCst);
                return true;
            }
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
fn kid_link(app: &tauri::AppHandle, arg: &str) {
    let Ok(u) = arg.parse::<tauri::Url>() else { return };
    if u.scheme() != "kawaii" || u.host_str() != Some("auth") { return; }
    let (t, s) = kid_pairs(&u);
    kid_accept(app, t, s);
}

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Register the kawaii:// scheme for this user (no admin rights), pointing at this exe.
#[cfg(windows)]
fn register_scheme() {
    use windows_sys::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_WRITE, REG_OPTION_NON_VOLATILE, REG_SZ,
    };
    let Ok(exe) = std::env::current_exe() else { return };
    let cmd = format!("\"{}\" \"%1\"", exe.display());
    unsafe {
        let mut set_reg = |subkey: &str, name: Option<&str>, val: &str| {
            let mut hk: HKEY = std::ptr::null_mut();
            let sk = to_wide_null(subkey);
            if RegCreateKeyExW(
                HKEY_CURRENT_USER,
                sk.as_ptr(),
                0,
                std::ptr::null(),
                REG_OPTION_NON_VOLATILE,
                KEY_WRITE,
                std::ptr::null(),
                &mut hk,
                std::ptr::null_mut(),
            ) == 0
            {
                let v = to_wide_null(val);
                let nm = name.map(to_wide_null);
                let nm_ptr = nm.as_ref().map_or(std::ptr::null(), |x| x.as_ptr());
                RegSetValueExW(hk, nm_ptr, 0, REG_SZ, v.as_ptr() as *const u8, (v.len() * 2) as u32);
                RegCloseKey(hk);
            }
        };
        set_reg(r"Software\Classes\kawaii", None, "URL:Kawaii Radio");
        set_reg(r"Software\Classes\kawaii", Some("URL Protocol"), "");
        set_reg(r"Software\Classes\kawaii\shell\open\command", None, &cmd);
    }
}

/// Open a validated external link in the user's default browser / Telegram app.
fn open_external(url: &str, allow_tg: bool) -> bool {
    if url.is_empty() || url.len() > 2048 || url.chars().any(|c| c.is_control()) {
        return false;
    }
    let Ok(u) = tauri::Url::parse(url) else { return false };
    let ok = match u.scheme() {
        "https" => u.host_str().is_some() && u.username().is_empty() && u.password().is_none(),
        "tg" if allow_tg => matches!(u.host_str(), Some("resolve" | "login" | "msg_url" | "join")),
        _ => false,
    };
    if !ok {
        return false;
    }
    #[cfg(windows)]
    {
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;
        let op = to_wide_null("open");
        let target = to_wide_null(u.as_str());
        unsafe {
            ShellExecuteW(std::ptr::null_mut(), op.as_ptr(), target.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL);
        }
    }
    #[cfg(not(windows))]
    {
        #[cfg(target_os = "macos")]
        let opener = "/usr/bin/open";
        #[cfg(not(target_os = "macos"))]
        let opener = "xdg-open";
        if std::process::Command::new(opener).arg(u.as_str()).spawn().is_err() {
            return false;
        }
    }
    true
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
    let new_win_app = app.clone();
    let b = tauri::WebviewWindowBuilder::new(&app, KID_WIN, tauri::WebviewUrl::External(url))
        .title("Kawaii ID · Kirish")
        .inner_size(480.0, 720.0)
        .min_inner_size(380.0, 520.0)
        .center()
        .resizable(true)
        .focused(true)
        .initialization_script(KID_SCRIPT)
        // target=_blank links (the Telegram button) open in the Telegram app / browser; the page keeps waiting
        .on_new_window(move |u, _| {
            let _ = &new_win_app;
            open_external(u.as_str(), true);
            tauri::webview::NewWindowResponse::Deny
        })
        .on_navigation(move |u| {
            let auth = matches!(u.scheme(), "intent" | "kawaii") && u.host_str() == Some("auth")
                || (u.scheme() == "https" && u.host_str() == Some("radio.kawaii.uz") && u.path() == "/__desk_auth");
            if auth {
                let (t, s) = kid_pairs(u);
                if kid_accept(&nav_app, t, s) {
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
                open_external(u.as_str(), true);
                return false;
            }
            if u.as_str() == "about:blank" {
                return true;
            }
            if u.scheme() == "https" {
                if let Some(h) = u.host_str() {
                    return h == "radio.kawaii.uz"
                        || h == "id.kawaii.uz"
                        || h.ends_with(".kawaii.uz")
                        || h == "oauth.telegram.org"
                        || h == "telegram.org"
                        || h.ends_with(".telegram.org");
                }
            }
            false
        });
    let win = b.build().map_err(|e| format!("{e}"))?;
    win.on_window_event(|ev| {
        if matches!(ev, tauri::WindowEvent::Destroyed) {
            *KID_STATE.lock().unwrap() = None;
        }
    });
    Ok(())
}

/// True once when the login window or deep link has stored a fresh DPAPI-protected token.
#[tauri::command]
fn kid_take() -> bool {
    KID_FRESH.swap(false, Ordering::SeqCst)
}

#[tauri::command]
fn kid_has_token() -> bool {
    KID_TOKEN.lock().unwrap().is_some()
}

#[tauri::command]
fn kid_migrate_token(app: tauri::AppHandle, token: String) -> bool {
    let mut cur = KID_TOKEN.lock().unwrap();
    if cur.is_some() {
        return true;
    }
    if valid_kid_token(&token) {
        save_kid_token(&app, &token);
        *cur = Some(token);
        return true;
    }
    false
}

/// Is the login window still open (the user may close it without signing in).
#[tauri::command]
fn kid_open(app: tauri::AppHandle) -> bool {
    app.get_webview_window(KID_WIN).is_some()
}

fn valid_id_field(s: &str, max_len: usize) -> bool {
    !s.is_empty() && s.len() <= max_len && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn read_bounded(r: ureq::Response, max_bytes: u64) -> String {
    use std::io::Read;
    let mut buf = Vec::new();
    let _ = r.into_reader().take(max_bytes).read_to_end(&mut buf);
    String::from_utf8_lossy(&buf).into_owned()
}

/// Account and listening calls, made from here (token stays in Rust): /auth/me, /auth/logout, /auth/sync, /chat/play.
#[tauri::command]
async fn kid_api(app: tauri::AppHandle, path: String, uid: String, key: String, body: Option<String>) -> Result<(u16, String), String> {
    let (post, is_json) = match path.as_str() {
        "/auth/me" => (false, false),
        "/auth/logout" => (true, false),
        "/auth/sync" => (body.is_some(), true),
        "/chat/play" => (true, true),
        _ => return Err("not allowed".into()),
    };
    if !valid_id_field(&uid, 64) || !valid_id_field(&key, 128) {
        return Err("bad chat credentials".into());
    }
    if let Some(ref b) = body {
        if b.len() > 2 * 1024 * 1024 {
            return Err("payload too large".into());
        }
    }
    let token = KID_TOKEN.lock().unwrap().clone().unwrap_or_default();
    let is_logout = path == "/auth/logout";
    let is_me = path == "/auth/me";
    let res = tauri::async_runtime::spawn_blocking(move || {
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
            Ok(r) => { let st = r.status(); Ok((st, read_bounded(r, 4 * 1024 * 1024))) }
            Err(ureq::Error::Status(st, r)) => Ok((st, read_bounded(r, 1024 * 1024))),
            Err(e) => Err(format!("{e}")),
        }
    })
    .await
    .map_err(|e| format!("{e}"))??;
    if is_logout || (is_me && res.0 == 401) {
        clear_kid_token(&app);
        kchat_clear_auth();
    }
    Ok(res)
}

/* ───────────── Kawaii Chat (wss://chat.kawaii.uz/v1/ws) — umumiy ekotizim chati */

const KCHAT_WS: &str = "wss://chat.kawaii.uz/v1/ws";
const KCHAT_SITE: &str = "https://chat.kawaii.uz/v1/ws";
const KID_REFRESH_URL: &str = "https://id.kawaii.uz/auth/refresh";

enum KchatCmd {
    Send(String),
    Reconnect,
    ClearAuth,
}

static KCHAT_JWT: Mutex<Option<String>> = Mutex::new(None);
static KCHAT_TX: Mutex<Option<std::sync::mpsc::Sender<KchatCmd>>> = Mutex::new(None);

fn kchat_clear_auth() {
    *KCHAT_JWT.lock().unwrap() = None;
    if let Some(tx) = KCHAT_TX.lock().unwrap().as_ref() {
        let _ = tx.send(KchatCmd::ClearAuth);
    }
}

fn kchat_now_sec() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn kchat_jwt_exp(tok: &str) -> i64 {
    use base64::Engine;
    let Some(mid) = tok.split('.').nth(1) else { return 0 };
    let Ok(raw) = base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(mid) else { return 0 };
    let Ok(v) = serde_json::from_slice::<serde_json::Value>(&raw) else { return 0 };
    v.get("exp").and_then(|x| x.as_i64()).unwrap_or(0)
}

fn kchat_webview_cookies(app: &tauri::AppHandle, url_str: &str) -> Vec<(String, String)> {
    let Ok(url) = url_str.parse::<tauri::Url>() else { return Vec::new() };
    let Some(w) = app.get_webview_window("main") else { return Vec::new() };
    let mut out: Vec<(String, String)> = w
        .cookies_for_url(url)
        .unwrap_or_default()
        .into_iter()
        .map(|c| (c.name().to_string(), c.value().to_string()))
        .collect();
    if out.is_empty() {
        let host = url_str
            .trim_start_matches("https://")
            .split('/')
            .next()
            .unwrap_or("");
        if let Ok(all) = w.cookies() {
            for c in all {
                let dom = c.domain().unwrap_or("").trim_start_matches('.');
                if !dom.is_empty() && (host == dom || host.ends_with(&format!(".{dom}"))) {
                    out.push((c.name().to_string(), c.value().to_string()));
                }
            }
        }
    }
    out
}

fn kchat_refresh_jwt(app: &tauri::AppHandle) -> Option<String> {
    let mut id_cookies = kchat_webview_cookies(app, KID_REFRESH_URL);
    if id_cookies.is_empty() {
        id_cookies = kchat_webview_cookies(app, "https://id.kawaii.uz/");
    }
    if id_cookies.is_empty() {
        return None;
    }
    let cookie_hdr = id_cookies
        .iter()
        .map(|(k, v)| format!("{k}={v}"))
        .collect::<Vec<_>>()
        .join("; ");
    let tls = native_tls::TlsConnector::new().ok()?;
    let agent = ureq::AgentBuilder::new()
        .tls_connector(Arc::new(tls))
        .redirects(0)
        .timeout(std::time::Duration::from_secs(10))
        .build();
    let resp = agent
        .post(KID_REFRESH_URL)
        .set("Cookie", &cookie_hdr)
        .set("User-Agent", "KawaiiRadioDesk")
        .set("Accept-Language", "uz")
        .call()
        .ok()?;
    let mut fresh_jwt = None;
    for sc in resp.all("Set-Cookie") {
        let first = sc.split(';').next().unwrap_or("").trim();
        if let Some(val) = first.strip_prefix("kawaii_id=") {
            if !val.is_empty() && kchat_jwt_exp(val) > kchat_now_sec() {
                *KCHAT_JWT.lock().unwrap() = Some(val.to_string());
                fresh_jwt = Some(val.to_string());
            }
        }
    }
    fresh_jwt
}

fn kchat_get_jwt(app: &tauri::AppHandle, force_refresh: bool) -> Option<String> {
    let now = kchat_now_sec();
    if !force_refresh {
        if let Some(tok) = KCHAT_JWT.lock().unwrap().clone() {
            if kchat_jwt_exp(&tok) > now + 60 {
                return Some(tok);
            }
        }
        for (k, v) in kchat_webview_cookies(app, KCHAT_SITE) {
            if k == "kawaii_id" && !v.is_empty() && kchat_jwt_exp(&v) > now + 60 {
                *KCHAT_JWT.lock().unwrap() = Some(v.clone());
                return Some(v);
            }
        }
    }
    kchat_refresh_jwt(app)
}

fn kchat_run(app: tauri::AppHandle, rx: std::sync::mpsc::Receiver<KchatCmd>) {
    use std::io::ErrorKind;
    use std::time::{Duration, Instant};
    use tauri::Emitter;
    use tungstenite::client::IntoClientRequest;
    use tungstenite::http::HeaderValue;
    use tungstenite::stream::MaybeTlsStream;
    use tungstenite::Message;

    let mut attempt: u32 = 0;
    loop {
        let _ = app.emit("kchat-status", "connecting");
        let jwt = kchat_get_jwt(&app, false);
        let mut req = match KCHAT_WS.into_client_request() {
            Ok(r) => r,
            Err(_) => break,
        };
        req.headers_mut().insert(
            "User-Agent",
            HeaderValue::from_static(concat!("KawaiiRadioDesk/", env!("CARGO_PKG_VERSION"))),
        );
        if let Some(ref tok) = jwt {
            if let Ok(hv) = HeaderValue::from_str(&format!("kawaii_id={tok}")) {
                req.headers_mut().insert("Cookie", hv);
            }
        }

        let mut quick = false;
        let mut instant_reconnect = false;
        match tungstenite::connect(req) {
            Ok((mut ws, _)) => {
                attempt = 0;
                match ws.get_mut() {
                    MaybeTlsStream::Plain(s) => { let _ = s.set_read_timeout(Some(Duration::from_millis(120))); }
                    MaybeTlsStream::NativeTls(s) => { let _ = s.get_mut().set_read_timeout(Some(Duration::from_millis(120))); }
                    _ => {}
                }
                let _ = app.emit("kchat-status", "online");
                let mut last_ping = Instant::now();

                loop {
                    while let Ok(cmd) = rx.try_recv() {
                        match cmd {
                            KchatCmd::Send(payload) => {
                                if ws.send(Message::Text(payload)).is_err() {
                                    instant_reconnect = true;
                                    break;
                                }
                            }
                            KchatCmd::Reconnect => {
                                let _ = ws.close(None);
                                instant_reconnect = true;
                                break;
                            }
                            KchatCmd::ClearAuth => {
                                *KCHAT_JWT.lock().unwrap() = None;
                                let _ = ws.close(None);
                                instant_reconnect = true;
                                break;
                            }
                        }
                    }
                    if instant_reconnect {
                        break;
                    }
                    if last_ping.elapsed() >= Duration::from_secs(25) {
                        last_ping = Instant::now();
                        if ws.send(Message::Ping(Vec::new())).is_err() {
                            break;
                        }
                    }
                    match ws.read() {
                        Ok(Message::Text(txt)) => {
                            if txt != "pong" {
                                if txt.contains("\"REAUTH\"") {
                                    if let Some(new_tok) = kchat_get_jwt(&app, true) {
                                        let auth_msg = serde_json::json!({ "type": "auth", "token": new_tok }).to_string();
                                        let _ = ws.send(Message::Text(auth_msg));
                                    }
                                }
                                let _ = app.emit("kchat-frame", txt);
                            }
                        }
                        Ok(Message::Ping(data)) => {
                            let _ = ws.send(Message::Pong(data));
                        }
                        Ok(Message::Pong(_)) => {}
                        Ok(Message::Close(cf)) => {
                            if let Some(f) = cf {
                                let code: u16 = f.code.into();
                                if code == 1012 || code == 4000 {
                                    quick = true;
                                }
                            }
                            break;
                        }
                        Ok(_) => {}
                        Err(tungstenite::Error::Io(ref e))
                            if e.kind() == ErrorKind::WouldBlock || e.kind() == ErrorKind::TimedOut => {}
                        Err(_) => break,
                    }
                }
            }
            Err(_) => {}
        }

        let _ = app.emit("kchat-status", "offline");
        if instant_reconnect {
            continue;
        }
        attempt = attempt.saturating_add(1);
        let wait_ms: u64 = if quick {
            1500
        } else {
            (1500u64.saturating_mul(1u64 << attempt.min(4))).min(20000)
        };
        match rx.recv_timeout(Duration::from_millis(wait_ms)) {
            Ok(KchatCmd::ClearAuth) => {
                *KCHAT_JWT.lock().unwrap() = None;
            }
            Ok(KchatCmd::Reconnect) => {}
            Ok(KchatCmd::Send(_)) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
        }
    }
}

#[tauri::command]
async fn kchat_start(app: tauri::AppHandle) -> Result<(), String> {
    let mut slot = KCHAT_TX.lock().unwrap();
    if let Some(tx) = slot.as_ref() {
        let _ = tx.send(KchatCmd::Reconnect);
        return Ok(());
    }
    let (tx, rx) = std::sync::mpsc::channel();
    *slot = Some(tx);
    drop(slot);
    std::thread::spawn(move || kchat_run(app, rx));
    Ok(())
}

#[tauri::command]
async fn kchat_reconnect() -> Result<(), String> {
    *KCHAT_JWT.lock().unwrap() = None;
    if let Some(tx) = KCHAT_TX.lock().unwrap().as_ref() {
        let _ = tx.send(KchatCmd::Reconnect);
    }
    Ok(())
}

#[tauri::command]
async fn kchat_send(payload: String) -> Result<(), String> {
    if payload.is_empty() || payload.len() > 8192 {
        return Err("bad chat payload".into());
    }
    if let Some(tx) = KCHAT_TX.lock().unwrap().as_ref() {
        tx.send(KchatCmd::Send(payload)).map_err(|_| "chat offline".to_string())?;
        Ok(())
    } else {
        Err("chat not started".into())
    }
}

#[tauri::command]
async fn kchat_stickers(app: tauri::AppHandle) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let Some(tok) = kchat_get_jwt(&app, false) else {
            return Ok("{\"data\":[]}".to_string());
        };
        let tls = native_tls::TlsConnector::new().map_err(|e| format!("{e}"))?;
        let agent = ureq::AgentBuilder::new()
            .tls_connector(Arc::new(tls))
            .timeout(std::time::Duration::from_secs(12))
            .build();
        match agent
            .get("https://id.kawaii.uz/api/v1/me/stickers")
            .set("Cookie", &format!("kawaii_id={tok}"))
            .set("User-Agent", "KawaiiRadioDesk")
            .call()
        {
            Ok(r) => Ok(read_bounded(r, 2 * 1024 * 1024)),
            Err(ureq::Error::Status(_, r)) => Ok(read_bounded(r, 256 * 1024)),
            Err(e) => Err(format!("{e}")),
        }
    })
    .await
    .map_err(|e| format!("{e}"))?
}

/// The public Kawaii ID profile (LEVEL / XP / season RANK): https://id.kawaii.uz/api/v1/u/{username}.
#[tauri::command]
async fn kid_public(username: String) -> Result<(u16, String), String> {
    if username.is_empty()
        || username.len() > 64
        || username == "."
        || username.contains("..")
        || !username.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-')
    {
        return Err("bad username".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let tls = native_tls::TlsConnector::new().map_err(|e| format!("{e}"))?;
        let agent = ureq::AgentBuilder::new().tls_connector(Arc::new(tls)).timeout(std::time::Duration::from_secs(15)).build();
        match agent.get(&format!("https://id.kawaii.uz/api/v1/u/{username}")).set("User-Agent", "KawaiiRadioDesk").call() {
            Ok(r) => { let st = r.status(); Ok((st, read_bounded(r, 2 * 1024 * 1024))) }
            Err(ureq::Error::Status(st, r)) => Ok((st, read_bounded(r, 512 * 1024))),
            Err(e) => Err(format!("{e}")),
        }
    })
    .await
    .map_err(|e| format!("{e}"))?
}

/* ───────── Yangilanish: radio.kawaii.uz/files/desk/latest.json va imzolangan paketlar */

struct PendingUpdate {
    update: tauri_plugin_updater::Update,
    bytes: Vec<u8>,
}

static PENDING_UPDATE: Mutex<Option<PendingUpdate>> = Mutex::new(None);

/// Windows, macOS va Linux AppImage fonda parolsiz yangilanadi; DEB/RPM da tizim tasdig'i kerak bo'ladi.
fn can_silent_auto_install() -> bool {
    #[cfg(target_os = "linux")]
    {
        std::env::var_os("APPIMAGE").is_some()
    }
    #[cfg(not(target_os = "linux"))]
    {
        true
    }
}

/// Ilova yopilayotganda fonda yuklab olingan yangilanish bor bo'lsa, avtomatik o'rnatadi.
fn apply_pending_on_exit() {
    if !can_silent_auto_install() {
        return;
    }
    let pending = PENDING_UPDATE.lock().ok().and_then(|mut g| g.take());
    if let Some(p) = pending {
        let _ = p.update.restart_after_install(false).install(&p.bytes);
    }
}

/// Yangi versiya bor-yo'qligini tekshiradi: Some({version, current, notes, silent}) yoki None.
#[tauri::command]
async fn update_check(app: tauri::AppHandle) -> Result<Option<serde_json::Value>, String> {
    use tauri_plugin_updater::UpdaterExt;
    let up = app.updater().map_err(|e| format!("{e}"))?;
    match up.check().await.map_err(|e| format!("{e}"))? {
        Some(u) => Ok(Some(serde_json::json!({
            "version": u.version,
            "current": u.current_version,
            "notes": u.body.clone().unwrap_or_default(),
            "silent": can_silent_auto_install()
        }))),
        None => Ok(None),
    }
}

/// Yangilanishni fonda yuklab oladi (ijroni to'xtatmasdan); o'rnatishga tayyor holda saqlaydi.
#[tauri::command]
async fn update_download(app: tauri::AppHandle, window: WebviewWindow, version: String) -> Result<(), String> {
    use tauri::Emitter;
    use tauri_plugin_updater::UpdaterExt;
    if PENDING_UPDATE.lock().ok().and_then(|g| g.as_ref().map(|p| p.update.version == version)).unwrap_or(false) {
        return Ok(());
    }
    let up = app.updater().map_err(|e| format!("{e}"))?;
    let u = up.check().await.map_err(|e| format!("{e}"))?.ok_or("Yangilanish topilmadi")?;
    if u.version != version {
        return Err("Versiya oʻzgardi, qayta tekshiring".into());
    }
    let mut got: u64 = 0;
    let w = window.clone();
    let bytes = u
        .download(
            move |chunk, total| {
                got += chunk as u64;
                let _ = w.emit("update-progress", serde_json::json!({ "got": got, "total": total.unwrap_or(0) }));
            },
            || {},
        )
        .await
        .map_err(|e| format!("{e}"))?;
    *PENDING_UPDATE.lock().unwrap() = Some(PendingUpdate { update: u, bytes });
    Ok(())
}

/// Yuklab olingan yangilanishning imzosini tekshirib o'rnatadi va kerak bo'lsa ilovani qayta ishga tushiradi.
#[tauri::command]
async fn update_apply(app: tauri::AppHandle, restart: Option<bool>) -> Result<(), String> {
    let pending = PENDING_UPDATE.lock().unwrap().take().ok_or("Yuklangan yangilanish topilmadi")?;
    let want_restart = restart.unwrap_or(true);
    let updater = if want_restart { pending.update } else { pending.update.restart_after_install(false) };
    updater.install(&pending.bytes).map_err(|e| format!("{e}"))?;
    if want_restart {
        app.restart();
    }
    Ok(())
}

/// Eski oqim bilan moslik: agar allaqachon yuklangan bo'lsa darhol o'rnatadi, bo'lmasa yuklab o'rnatadi.
#[tauri::command]
async fn update_install(app: tauri::AppHandle, window: WebviewWindow, version: String) -> Result<(), String> {
    use tauri::Emitter;
    use tauri_plugin_updater::UpdaterExt;
    let cached = {
        let mut g = PENDING_UPDATE.lock().unwrap();
        if g.as_ref().map(|p| p.update.version == version).unwrap_or(false) { g.take() } else { None }
    };
    if let Some(p) = cached {
        p.update.install(&p.bytes).map_err(|e| format!("{e}"))?;
        app.restart();
    }
    let up = app.updater().map_err(|e| format!("{e}"))?;
    let u = up.check().await.map_err(|e| format!("{e}"))?.ok_or("Yangilanish topilmadi")?;
    if u.version != version {
        return Err("Versiya oʻzgardi, qayta tekshiring".into());
    }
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

/// Open an external https URL in the user's default browser.
#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !open_external(&url, false) {
        return Err("invalid url".into());
    }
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
            "https://api.open-meteo.com/v1/forecast?latitude={lat:.4}&longitude={lon:.4}&current=temperature_2m,weather_code,is_day,cloud_cover,precipitation,wind_speed_10m,wind_direction_10m&timezone=auto"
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
            "wind": cur["wind_speed_10m"],
            "direction": cur["wind_direction_10m"],
            "cloud": cur["cloud_cover"],
            "precipitation": cur["precipitation"],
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
            for a in &argv { kid_link(app, a); }
            if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); }
        }))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![window_action, start_drag, start_resize, is_maximized, set_size, open_external_url, get_weather, kid_login, kid_take, kid_has_token, kid_migrate_token, kid_open, kid_api, kid_public, kchat_start, kchat_reconnect, kchat_send, kchat_stickers, update_check, update_download, update_apply, update_install])
        .setup(|app| {
            use tauri::Emitter;
            use tauri::menu::{Menu, MenuItem};
            use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
            load_kid_token(app.handle());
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
                        apply_pending_on_exit();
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
                        "quit" => {
                            apply_pending_on_exit();
                            app.exit(0);
                        }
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
        .build(tauri::generate_context!())
        .expect("Kawaii Radio could not start")
        .run(|_app, _event| {
            // Restore the window from the Dock after hiding it via the tray.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { has_visible_windows: false, .. } = _event {
                if let Some(w) = _app.get_webview_window("main") {
                    let _ = w.show();
                    let _ = w.unminimize();
                    let _ = w.set_focus();
                }
            }
        });
}
