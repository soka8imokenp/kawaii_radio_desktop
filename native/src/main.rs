// KR-01 DESK — sunset release: the legacy desktop radio has ended its test run and no longer
// plays audio or connects to chat. The built-in signed updater stays active so listeners can
// upgrade directly to the upcoming new desktop release once published.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[allow(dead_code)]
mod gfx;
#[allow(dead_code)]
mod kid;
#[allow(dead_code)]
mod net;
#[allow(dead_code)]
mod scene;
#[allow(dead_code)]
mod spectrum;
#[allow(dead_code)]
mod store;
mod sunset;
#[allow(dead_code)]
mod text;
mod updater;
#[cfg(windows)]
mod win;

use gfx::{Batch, Gfx};
use std::sync::Arc;
use std::time::{Duration, Instant};
use sunset::{SunsetBtn, SunsetView, TELEGRAM_URL};
use winit::application::ApplicationHandler;
use winit::dpi::LogicalSize;
use winit::event::{ElementState, MouseButton, WindowEvent};
use winit::event_loop::{ActiveEventLoop, ControlFlow, EventLoop, EventLoopProxy};
use winit::keyboard::{Key as WKey, NamedKey};
use winit::window::{CursorIcon, ResizeDirection, Window, WindowId};

const ICON: &[u8] = include_bytes!("../../app/icons/icon.png");
const LOGO: &[u8] = include_bytes!("../assets/logo-bunny.png");

/// Subtle surface grain texture for the hardware chassis.
fn gen_grain(g: &mut Gfx) -> usize {
    let mut seed: u32 = 0x2545_f491;
    let mut rnd = move || {
        seed ^= seed << 13;
        seed ^= seed >> 17;
        seed ^= seed << 5;
        seed as f32 / u32::MAX as f32
    };
    let mut v = Vec::with_capacity(512 * 256 * 4);
    for _ in 0..512 * 256 {
        v.extend([255, 255, 255, (rnd().clamp(0.0, 1.0) * 255.0) as u8]);
    }
    g.texture_tiled(512, 256, &v)
}

enum Msg {
    Focus,
    Update(updater::Update),
    Checked,
    Updating(f32),
    UpdateFailed(String),
}

struct State {
    gfx: Gfx,
    text: text::TextLayer,
    logo: usize,
    grain: usize,
    view: SunsetView,
    started: Instant,
    proxy: EventLoopProxy<Msg>,
    cursor: (f32, f32),
    edge: Option<ResizeDirection>,
    snap: Option<(Instant, (u32, u32))>,
    size: (u32, u32),
    pressed: Option<SunsetBtn>,
    update: Option<updater::Update>,
    checking: Option<String>,
    updating: bool,
    progress: f32,
    toast: Option<(String, Instant)>,
}

impl State {
    fn toast(&mut self, msg: &str) {
        self.toast = Some((msg.to_string(), Instant::now()));
    }

    fn edge_at(&self, x: f64, y: f64) -> Option<ResizeDirection> {
        let w = &self.gfx.window;
        if w.is_maximized() || w.fullscreen().is_some() {
            return None;
        }
        let s = w.inner_size();
        let (ww, hh) = (s.width as f64, s.height as f64);
        let b = 7.0 * w.scale_factor();
        let c = 22.0 * w.scale_factor();
        let (l, r, t, btm) = (x < b, x > ww - b, y < b, y > hh - b);
        let (lc, rc, tc, bc) = (x < c, x > ww - c, y < c, y > hh - c);
        Some(match () {
            _ if (t && lc) || (l && tc) => ResizeDirection::NorthWest,
            _ if (t && rc) || (r && tc) => ResizeDirection::NorthEast,
            _ if (btm && lc) || (l && bc) => ResizeDirection::SouthWest,
            _ if (btm && rc) || (r && bc) => ResizeDirection::SouthEast,
            _ if l => ResizeDirection::West,
            _ if r => ResizeDirection::East,
            _ if t => ResizeDirection::North,
            _ if btm => ResizeDirection::South,
            _ => return None,
        })
    }

    fn check_updates(&mut self) {
        if self.updating || self.checking.as_deref() == Some("Yangilanish tekshirilmoqda…") {
            return;
        }
        self.checking = Some("Yangilanish tekshirilmoqda…".into());
        let p = self.proxy.clone();
        std::thread::spawn(move || {
            let _ = p.send_event(match updater::check() {
                Some(u) => Msg::Update(u),
                None => Msg::Checked,
            });
        });
    }

    fn start_update(&mut self) {
        let Some(u) = self.update.clone() else { return };
        if self.updating {
            return;
        }
        self.updating = true;
        self.progress = 0.0;
        self.checking = Some("Yuklab olinmoqda… 0%".into());
        self.toast("YUKLAB OLINMOQDA… 0%");
        let p = self.proxy.clone();
        std::thread::spawn(move || {
            let p2 = p.clone();
            if let Err(e) = updater::install(&u, &move |f| {
                let _ = p2.send_event(Msg::Updating(f));
            }) {
                let _ = p.send_event(Msg::UpdateFailed(e));
            }
        });
    }

    fn on_button(&mut self, btn: SunsetBtn) {
        match btn {
            SunsetBtn::Min => self.gfx.window.set_minimized(true),
            SunsetBtn::Max => self.gfx.window.set_maximized(!self.gfx.window.is_maximized()),
            SunsetBtn::Close => std::process::exit(0),
            SunsetBtn::Telegram => {
                kid::open_url(TELEGRAM_URL);
                self.toast("TELEGRAM KANAL OCHILMOQDA");
            }
            SunsetBtn::UpdateOrCheck => {
                if self.update.is_some() {
                    self.start_update();
                } else {
                    self.check_updates();
                }
            }
        }
    }
}

struct App {
    proxy: EventLoopProxy<Msg>,
    st: Option<State>,
    next_frame: Instant,
}

impl ApplicationHandler<Msg> for App {
    fn resumed(&mut self, el: &ActiveEventLoop) {
        if self.st.is_some() {
            return;
        }
        let attrs = Window::default_attributes()
            .with_title("Kawaii Radio")
            .with_inner_size(LogicalSize::new(1200.0, 675.0))
            .with_min_inner_size(LogicalSize::new(640.0, 360.0))
            .with_decorations(false);
        #[cfg(windows)]
        let attrs = winit::platform::windows::WindowAttributesExtWindows::with_undecorated_shadow(attrs, true);
        #[cfg(target_os = "linux")]
        let attrs = winit::platform::wayland::WindowAttributesExtWayland::with_name(attrs, "kawaii-radio", "kawaii-radio");
        #[cfg(target_os = "linux")]
        let attrs = winit::platform::x11::WindowAttributesExtX11::with_name(attrs, "kawaii-radio", "kawaii-radio");
        let window = Arc::new(el.create_window(attrs).expect("window"));
        #[cfg(windows)]
        win::setup(&window);
        if let Ok(i) = image::load_from_memory(ICON) {
            let i = i.to_rgba8();
            let (w, h) = i.dimensions();
            if let Ok(ic) = winit::window::Icon::from_rgba(i.into_raw(), w, h) {
                #[cfg(windows)]
                winit::platform::windows::WindowExtWindows::set_taskbar_icon(&*window, Some(ic.clone()));
                window.set_window_icon(Some(ic));
            }
        }
        let mut gfx = pollster::block_on(Gfx::new(window.clone()));
        let logo = gfx.texture_image(LOGO).expect("logo");
        let grain = gen_grain(&mut gfx);
        gfx.lenses = [([96.0, 134.0, 1824.0, 774.0], [0.022, 0.001, 34.0]), ([0.0; 4], [0.0; 3])];
        let text = text::TextLayer::new(&gfx.device, &gfx.queue, gfx.config.format);

        self.st = Some(State {
            gfx,
            text,
            logo,
            grain,
            view: SunsetView::new(),
            started: Instant::now(),
            proxy: self.proxy.clone(),
            cursor: (0.0, 0.0),
            edge: None,
            snap: None,
            size: (0, 0),
            pressed: None,
            update: None,
            checking: Some("Yangilanish tekshirilmoqda…".into()),
            updating: false,
            progress: 0.0,
            toast: None,
        });

        // Automatic update check on launch and every 6 hours so the upcoming new version is detected right away.
        let p_upd = self.proxy.clone();
        std::thread::spawn(move || loop {
            match updater::check() {
                Some(u) => {
                    let _ = p_upd.send_event(Msg::Update(u));
                }
                None => {
                    let _ = p_upd.send_event(Msg::Checked);
                }
            }
            std::thread::sleep(Duration::from_secs(6 * 3600));
        });

        // Single-instance focus handoff
        let p_focus = self.proxy.clone();
        kid::listen(move |_| {
            let _ = p_focus.send_event(Msg::Focus);
        });
        window.request_redraw();
    }

    fn user_event(&mut self, _el: &ActiveEventLoop, msg: Msg) {
        let Some(st) = self.st.as_mut() else { return };
        match msg {
            Msg::Focus => st.gfx.window.focus_window(),
            Msg::Update(u) => {
                let is_new = st.update.is_none();
                st.checking = None;
                if is_new {
                    st.toast(&format!("YANGI VERSIYA CHIQQAN · v{}", u.version));
                }
                st.update = Some(u);
            }
            Msg::Checked => {
                if !st.updating {
                    st.checking = Some("Hozircha yangi versiya chiqmagan · tez kunda".into());
                }
            }
            Msg::Updating(f) => {
                st.progress = f;
                let t = if f >= 1.0 {
                    "O'rnatilmoqda… yangi ilova o'zi ochiladi".to_string()
                } else {
                    format!("Yuklab olinmoqda… {}%", (f * 100.0) as u32)
                };
                st.toast(&t.to_uppercase());
                st.checking = Some(t);
            }
            Msg::UpdateFailed(e) => {
                st.updating = false;
                st.progress = 0.0;
                st.checking = Some(format!("Yangilab bo'lmadi: {e}"));
                st.toast(&format!("YANGILAB BO'LMADI · {}", e.to_uppercase()));
            }
        }
    }

    fn about_to_wait(&mut self, el: &ActiveEventLoop) {
        let now = Instant::now();
        if let Some(st) = &mut self.st {
            if let Some((at, (w0, h0))) = st.snap {
                if at.elapsed() > Duration::from_millis(220) {
                    st.snap = None;
                    let (w, h) = st.size;
                    let by_w = (w as i64 - w0 as i64).abs() * 9 >= (h as i64 - h0 as i64).abs() * 16;
                    let sz = if by_w {
                        winit::dpi::PhysicalSize::new(w, w * 9 / 16)
                    } else {
                        winit::dpi::PhysicalSize::new(h * 16 / 9, h)
                    };
                    let _ = st.gfx.window.request_inner_size(sz);
                }
            }
        }
        if now >= self.next_frame {
            if let Some(st) = &self.st {
                st.gfx.window.request_redraw();
            }
            self.next_frame = (self.next_frame + Duration::from_micros(16_667)).max(now);
        }
        el.set_control_flow(ControlFlow::WaitUntil(self.next_frame));
    }

    fn window_event(&mut self, el: &ActiveEventLoop, _id: WindowId, ev: WindowEvent) {
        let resized = matches!(ev, WindowEvent::Resized(_));
        self.window_event_inner(el, ev);
        if resized {
            self.window_event_inner(el, WindowEvent::RedrawRequested);
        }
    }
}

impl App {
    fn window_event_inner(&mut self, _el: &ActiveEventLoop, ev: WindowEvent) {
        let Some(st) = self.st.as_mut() else { return };
        match ev {
            WindowEvent::CloseRequested => std::process::exit(0),
            WindowEvent::Resized(s) => {
                st.gfx.resize(s.width, s.height);
                if cfg!(not(windows)) && s.width > 0 && s.height > 0 {
                    let free = st.gfx.window.is_maximized() || st.gfx.window.fullscreen().is_some();
                    let off = (s.width as i64 * 9 - s.height as i64 * 16).abs() > 16 * 3;
                    if !free && off {
                        let before = st.snap.map(|x| x.1).unwrap_or(st.size);
                        st.snap = Some((Instant::now(), before));
                    } else {
                        st.snap = None;
                    }
                }
                st.size = (s.width, s.height);
            }
            WindowEvent::CursorMoved { position, .. } => {
                st.cursor = st.gfx.to_stage(position.x, position.y);
                let edge = st.edge_at(position.x, position.y);
                if edge != st.edge {
                    st.edge = edge;
                    st.gfx.window.set_cursor(match edge {
                        Some(ResizeDirection::East | ResizeDirection::West) => CursorIcon::EwResize,
                        Some(ResizeDirection::North | ResizeDirection::South) => CursorIcon::NsResize,
                        Some(ResizeDirection::NorthWest | ResizeDirection::SouthEast) => CursorIcon::NwseResize,
                        Some(ResizeDirection::NorthEast | ResizeDirection::SouthWest) => CursorIcon::NeswResize,
                        None if st.view.hit(st.cursor.0, st.cursor.1).is_some() => CursorIcon::Pointer,
                        None => CursorIcon::Default,
                    });
                } else if edge.is_none() {
                    let over_btn = st.view.hit(st.cursor.0, st.cursor.1).is_some();
                    st.gfx.window.set_cursor(if over_btn { CursorIcon::Pointer } else { CursorIcon::Default });
                }
            }
            WindowEvent::CursorLeft { .. } => {
                st.edge = None;
                st.pressed = None;
            }
            WindowEvent::MouseInput { state: ElementState::Pressed, button: MouseButton::Left, .. } if st.edge.is_some() => {
                if let Some(d) = st.edge {
                    let _ = st.gfx.window.drag_resize_window(d);
                }
            }
            WindowEvent::MouseInput { state, button: MouseButton::Left, .. } => {
                let (x, y) = st.cursor;
                match state {
                    ElementState::Pressed => {
                        if let Some(btn) = st.view.hit(x, y) {
                            st.pressed = Some(btn);
                        } else {
                            let _ = st.gfx.window.drag_window();
                        }
                    }
                    ElementState::Released => {
                        if let Some(btn) = st.pressed.take() {
                            if st.view.hit(x, y) == Some(btn) {
                                st.on_button(btn);
                            }
                        }
                    }
                }
            }
            WindowEvent::KeyboardInput { event, .. } if event.state == ElementState::Pressed => {
                if event.logical_key == WKey::Named(NamedKey::F11) {
                    let w = &st.gfx.window;
                    w.set_fullscreen(if w.fullscreen().is_some() {
                        None
                    } else {
                        Some(winit::window::Fullscreen::Borderless(None))
                    });
                } else if event.logical_key == WKey::Named(NamedKey::Escape) && st.gfx.window.fullscreen().is_some() {
                    st.gfx.window.set_fullscreen(None);
                }
            }
            WindowEvent::RedrawRequested => {
                let toast = st.toast.as_ref().map(|(s, at)| (s.as_str(), *at));
                let (batches, over, bloom, texts) = st.view.draw(
                    st.logo,
                    st.grain,
                    st.started,
                    st.cursor,
                    st.pressed,
                    st.update.as_ref(),
                    st.checking.as_deref(),
                    st.updating,
                    st.progress,
                    toast,
                );
                st.gfx.render(
                    &batches,
                    Some((&mut st.text, &texts)),
                    &over,
                    &[Batch { tex: None, quads: bloom, add: true, clip: None }],
                );
                st.text.trim();
            }
            _ => {}
        }
    }
}

fn main() {
    // `kawaii-radio --update`: install a newer version without opening a window
    if std::env::args().any(|a| a == "--update") {
        match updater::check() {
            None => println!("eng so'nggi versiya"),
            Some(u) => {
                println!("yangi versiya v{}", u.version);
                if let Err(e) = updater::install(&u, &|f| println!("{}%", (f * 100.0) as u32)) {
                    println!("xato: {e}");
                    std::process::exit(1);
                }
            }
        }
        return;
    }
    if std::env::var_os("KR_UPDATED").is_some() {
        for _ in 0..50 {
            if !kid::running() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    } else if kid::hand_over(None) {
        return;
    }
    let event_loop = EventLoop::<Msg>::with_user_event().build().expect("event loop");
    event_loop.set_control_flow(ControlFlow::Poll);
    let mut app = App { proxy: event_loop.create_proxy(), st: None, next_frame: Instant::now() };
    event_loop.run_app(&mut app).expect("run");
}
