//! Sunset / farewell screen for the legacy desktop app (KR-01 DESK).
//! Radio playback, chat, and background streaming are permanently disabled, while the built-in
//! signed updater stays fully operational so listeners can upgrade straight to the upcoming new
//! desktop release once published.

use crate::gfx::{Batch, Quad, STAGE_H, STAGE_W};
use crate::scene::{rgb, rgba, Canvas};
use crate::text::{self, Align, Txt};
use crate::updater;
use std::time::Instant;

pub const TELEGRAM_URL: &str = "https://t.me/kawaii_uz_official";

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum SunsetBtn {
    Min,
    Max,
    Close,
    Telegram,
    UpdateOrCheck,
}

pub struct SunsetView {
    pub hits: Vec<([f32; 4], SunsetBtn)>,
}

impl SunsetView {
    pub fn new() -> Self {
        Self { hits: Vec::new() }
    }

    pub fn hit(&self, x: f32, y: f32) -> Option<SunsetBtn> {
        for &(r, btn) in self.hits.iter().rev() {
            if x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3] {
                return Some(btn);
            }
        }
        None
    }

    #[allow(clippy::too_many_arguments)]
    pub fn draw(
        &mut self,
        logo_tex: usize,
        grain_tex: usize,
        started: Instant,
        cursor: (f32, f32),
        pressed: Option<SunsetBtn>,
        update: Option<&updater::Update>,
        checking: Option<&str>,
        updating: bool,
        progress: f32,
        toast: Option<(&str, Instant)>,
    ) -> (Vec<Batch>, Vec<Batch>, Vec<Quad>, Vec<Txt>) {
        self.hits.clear();
        let t = started.elapsed().as_secs_f32();
        let pulse = 0.68 + 0.32 * (t * 2.4).sin();

        let mut cv = Canvas::new();
        let mut over = Canvas::new();
        let mut bloom: Vec<Quad> = Vec::new();

        // 1. Machined graphite hardware chassis
        cv.flat(Quad::grad(0.0, 0.0, STAGE_W, STAGE_H, rgb(0x1c1e23), rgb(0x111216), true));
        cv.quad(
            Some(grain_tex),
            Quad {
                rect: [0.0, 0.0, STAGE_W, STAGE_H],
                uv: [0.0, 0.0, STAGE_W / 512.0, STAGE_H / 256.0],
                color: [1.0, 1.0, 1.0, 0.032],
                ..Quad::full()
            },
        );
        cv.flat(Quad::rim(2.0, 2.0, STAGE_W - 4.0, STAGE_H - 4.0, 22.0, 2.0, [1.0, 1.0, 1.0, 0.09], [0.0, 0.0, 0.0, 0.65]));

        // Corner hardware screws
        for (sx, sy) in [(44.0, 44.0), (STAGE_W - 44.0, 44.0), (44.0, STAGE_H - 44.0), (STAGE_W - 44.0, STAGE_H - 44.0)] {
            cv.flat(Quad::flat(sx - 9.0, sy - 9.0, 18.0, 18.0, [0.0, 0.0, 0.0, 0.55]).rounded(9.0));
            cv.flat(Quad::radial(sx - 7.5, sy - 7.5, 15.0, 15.0, rgb(0x6d737d), rgb(0x282b30)).rounded(7.5));
            cv.flat(Quad::rim(sx - 7.5, sy - 7.5, 15.0, 15.0, 7.5, 1.0, [1.0, 1.0, 1.0, 0.28], [0.0, 0.0, 0.0, 0.45]));
            cv.flat(Quad::flat(sx - 5.0, sy - 0.9, 10.0, 1.8, [0.08, 0.08, 0.09, 0.85]).rotated([sx, sy], 0.55));
            cv.flat(Quad::flat(sx - 0.9, sy - 5.0, 1.8, 10.0, [0.08, 0.08, 0.09, 0.85]).rotated([sx, sy], 0.55));
        }

        // 2. Top status rail
        let led_col = if update.is_some() { [0.28, 0.95, 0.52] } else { [0.96, 0.72, 0.24] };
        bloom.push(Quad::flat(102.0, 51.0, 16.0, 16.0, [led_col[0], led_col[1], led_col[2], 0.35 * pulse]).rounded(8.0));
        cv.light(Quad::glow(110.0, 59.0, 18.0, [led_col[0], led_col[1], led_col[2], 0.55 * pulse]));
        cv.flat(Quad::flat(104.0, 53.0, 12.0, 12.0, [led_col[0], led_col[1], led_col[2], 1.0]).rounded(6.0));
        cv.flat(Quad::flat(107.0, 55.5, 4.0, 4.0, [1.0, 1.0, 1.0, 0.75]).rounded(2.0));

        cv.text(
            Txt::new("KAWAII RADIO  ·  KR-01 DESK", text::BAR, 24.0, 134.0, 44.0, [232, 236, 242, 255])
                .weight(600),
        );
        cv.text(
            Txt::new(
                format!("v{}  ·  SINOV YAKUNLANDI", env!("CARGO_PKG_VERSION")),
                text::MONO,
                16.0,
                470.0,
                50.0,
                [142, 149, 162, 255],
            ),
        );

        // OFF AIR hardware badge
        let bx = 1390.0;
        cv.flat(Quad::flat(bx, 39.0, 210.0, 40.0, rgb(0x101114)).rounded(20.0));
        cv.flat(Quad::inset(bx, 39.0, 210.0, 40.0, 20.0, 6.0, [0.0, 0.0, 0.0, 0.7]));
        cv.flat(Quad::rim(bx, 39.0, 210.0, 40.0, 20.0, 1.0, [0.0, 0.0, 0.0, 0.5], [1.0, 1.0, 1.0, 0.08]));
        cv.flat(Quad::flat(bx + 20.0, 54.0, 10.0, 10.0, rgba(0xff4d5e, 0.45 + 0.45 * pulse)).rounded(5.0));
        cv.text(Txt::new("OFF AIR · YOPILDI", text::MONO, 15.0, bx + 42.0, 50.0, [196, 200, 210, 235]).weight(600));

        // Window control keys (min, max, close)
        for (idx, (btn, label, hover_bg)) in [
            (SunsetBtn::Min, "—", rgb(0x30343d)),
            (SunsetBtn::Max, "□", rgb(0x30343d)),
            (SunsetBtn::Close, "×", rgb(0xa8323e)),
        ]
        .into_iter()
        .enumerate()
        {
            let x = 1656.0 + idx as f32 * 56.0;
            let y = 39.0;
            let r = [x, y, x + 42.0, y + 40.0];
            let hov = cursor.0 >= r[0] && cursor.0 <= r[2] && cursor.1 >= r[1] && cursor.1 <= r[3];
            let dn = pressed == Some(btn);
            self.hits.push((r, btn));
            let bg = if dn {
                rgb(0x181a1f)
            } else if hov {
                hover_bg
            } else {
                rgb(0x23262d)
            };
            cv.flat(Quad::flat(x, y, 42.0, 40.0, bg).rounded(12.0));
            cv.flat(Quad::rim(x, y, 42.0, 40.0, 12.0, 1.0, [1.0, 1.0, 1.0, if hov { 0.22 } else { 0.1 }], [0.0, 0.0, 0.0, 0.5]));
            cv.text(
                Txt::new(label, text::MONO, if btn == SunsetBtn::Close { 24.0 } else { 20.0 }, x + 21.0, y + if btn == SunsetBtn::Close { 6.0 } else { 9.0 }, [230, 234, 240, 245])
                    .align(Align::Center)
                    .weight(600),
            );
        }

        // Top seam groove
        cv.flat(Quad::flat(96.0, 102.0, STAGE_W - 192.0, 2.0, [0.0, 0.0, 0.0, 0.55]));
        cv.flat(Quad::flat(96.0, 104.0, STAGE_W - 192.0, 1.0, [1.0, 1.0, 1.0, 0.06]));

        // 3. Recessed main phosphor CRT panel
        let tube = [96.0, 134.0, 1824.0, 774.0];
        let [tx0, ty0, tx1, ty1] = tube;
        let (tw, th) = (tx1 - tx0, ty1 - ty0);

        // Outer metallic bezel around CRT
        cv.flat(Quad::flat(tx0 - 14.0, ty0 - 14.0, tw + 28.0, th + 28.0, rgb(0x0d0e11)).rounded(44.0));
        cv.flat(Quad::rim(tx0 - 14.0, ty0 - 14.0, tw + 28.0, th + 28.0, 44.0, 1.5, [0.0, 0.0, 0.0, 0.7], [1.0, 1.0, 1.0, 0.08]));

        // Phosphor backplate clipped to rounded tube
        cv.mask = Some((tube, 34.0));
        cv.flat(Quad::flat(tx0, ty0, tw, th, rgb(0x060806)));
        cv.flat(Quad::radial(tx0 - tw * 0.2, ty0 - th * 0.15, tw * 1.4, th * 1.35, rgb(0x1e261a), rgb(0x060806)));
        cv.flat(Quad::radial(tx0 + 80.0, ty0 + 40.0, 680.0, 560.0, rgba(0xa0b964, 0.09), rgba(0xa0b964, 0.0)));
        cv.flat(Quad::dots(tx0, ty0, tw, th, 6.0, 1.15, rgba(0x9cb562, 0.065)));

        // Subtle divider between left emblem column and right message column
        let split_x = 640.0;
        cv.flat(Quad::grad(split_x, ty0 + 54.0, 1.5, th - 108.0, rgba(0xa8be70, 0.0), rgba(0xa8be70, 0.22), true));

        // --- Left column: Kawaii bunny emblem + calm sleeping spectrum ---
        let lc_cx = tx0 + (split_x - tx0) * 0.5;
        // Ambient radial behind bunny medallion
        cv.light(Quad::glow(lc_cx, ty0 + 205.0, 170.0, rgba(0xc6df7e, 0.12 * pulse)));
        cv.flat(Quad::flat(lc_cx - 102.0, ty0 + 103.0, 204.0, 204.0, rgba(0x0b0f0a, 0.85)).rounded(42.0));
        cv.flat(Quad::rim(lc_cx - 102.0, ty0 + 103.0, 204.0, 204.0, 42.0, 1.5, rgba(0xd6eb9c, 0.25), rgba(0x000000, 0.6)));
        // Bunny logo texture
        cv.quad(
            Some(logo_tex),
            Quad {
                rect: [lc_cx - 64.0, ty0 + 132.0, 128.0, 146.0],
                uv: [0.0, 0.0, 1.0, 1.0],
                color: [0.95, 0.98, 0.90, 0.96],
                ..Quad::full()
            },
        );

        cv.text(
            Txt::new("KAWAII RADIO", text::BAR, 40.0, lc_cx, ty0 + 332.0, [238, 244, 224, 255])
                .weight(600)
                .align(Align::Center)
                .glow([214, 232, 150, 95], 3.0),
        );
        cv.text(
            Txt::new("YANGI AVLOD · TEZ KUNDA", text::MONO, 17.0, lc_cx, ty0 + 388.0, [172, 194, 124, 235])
                .weight(600)
                .align(Align::Center),
        );

        // Resting dot-matrix wave inside left column
        let (wx, wy, ww, wh) = (tx0 + 78.0, ty0 + 448.0, (split_x - tx0) - 156.0, 118.0);
        cv.flat(Quad::flat(wx, wy, ww, wh, rgba(0x0a0e09, 0.72)).rounded(16.0));
        cv.flat(Quad::rim(wx, wy, ww, wh, 16.0, 1.0, rgba(0xa8be70, 0.2), rgba(0x000000, 0.5)));
        let bars = 24usize;
        let gap = 6.0;
        let bw = (ww - 44.0 - gap * (bars - 1) as f32) / bars as f32;
        let sweep = (t * 0.35) % 1.0;
        for i in 0..bars {
            let u = i as f32 / (bars - 1) as f32;
            let dist = (u - sweep).abs();
            let shimmer = (1.0 - dist * 5.0).clamp(0.0, 1.0);
            let h = 10.0 + 26.0 * shimmer + 5.0 * (t * 1.5 + i as f32 * 0.45).sin().abs();
            let bx_i = wx + 22.0 + i as f32 * (bw + gap);
            let by_i = wy + wh * 0.5 - h * 0.5;
            cv.flat(Quad::flat(bx_i, by_i, bw, h, rgba(0xc8e47e, 0.22 + 0.58 * shimmer)).rounded(3.0));
        }
        cv.text(
            Txt::new("EFIR TO'XTATILDI", text::VT, 24.0, lc_cx, wy + wh + 14.0, [145, 164, 108, 210])
                .align(Align::Center),
        );

        // --- Right column: Thank you message + live updater readout ---
        let rx = split_x + 68.0;
        let rw = tx1 - rx - 68.0;

        cv.text(
            Txt::new("XABAR  ·  KAWAII.UZ", text::MONO, 16.0, rx, ty0 + 58.0, [156, 180, 110, 220])
                .weight(600),
        );
        cv.text(
            Txt::new("Sinovda qatnashganingiz uchun rahmat!", text::MR, 44.0, rx, ty0 + 96.0, [242, 246, 232, 255])
                .weight(800)
                .wrap(rw)
                .line(54.0)
                .glow([218, 232, 162, 85], 3.0),
        );

        cv.text(
            Txt::new(
                "Kawaii Radio'ning eski kompyuter versiyasi o'z faoliyatini yakunladi — radio bu ilovada endi ishlamaydi.",
                text::MR,
                25.0,
                rx,
                ty0 + 232.0,
                [214, 224, 192, 245],
            )
            .weight(500)
            .wrap(rw)
            .line(36.0),
        );

        cv.text(
            Txt::new(
                "Tez kunda butunlay yangilangan, zamonaviy yangi kompyuter versiyasi chiqadi! Sinovda ishtirok etganingiz, tinglaganingiz va bizni qo'llab-quvvatlaganingiz uchun katta rahmat. Yangiliklarni kuzatib boring va biz bilan qoling!",
                text::MR,
                23.0,
                rx,
                ty0 + 328.0,
                [166, 180, 144, 235],
            )
            .weight(500)
            .wrap(rw)
            .line(34.0),
        );

        // Embedded LCD update-status panel inside right column
        let ux = rx;
        let uy = ty0 + 482.0;
        let uw = rw;
        let uh = 114.0;
        cv.flat(Quad::flat(ux, uy, uw, uh, rgba(0x0c110b, 0.85)).rounded(18.0));
        cv.flat(Quad::rim(
            ux,
            uy,
            uw,
            uh,
            18.0,
            1.2,
            if update.is_some() { rgba(0x52e088, 0.45) } else { rgba(0xa6bc6e, 0.25) },
            rgba(0x000000, 0.6),
        ));

        let status_dot = if updating {
            [0.32, 0.92, 0.56]
        } else if update.is_some() {
            [0.25, 0.96, 0.50]
        } else {
            [0.95, 0.72, 0.24]
        };
        cv.light(Quad::glow(ux + 28.0, uy + 32.0, 12.0, [status_dot[0], status_dot[1], status_dot[2], 0.55 * pulse]));
        cv.flat(Quad::flat(ux + 23.0, uy + 27.0, 10.0, 10.0, [status_dot[0], status_dot[1], status_dot[2], 1.0]).rounded(5.0));

        let status_title = if updating {
            format!("YANGILANISH O'RNATILMOQDA  ·  {}%", (progress * 100.0).round() as u32)
        } else if let Some(u) = update {
            format!("YANGI VERSIYA TAYYOR: v{}", u.version)
        } else {
            "YANGILANISH HOLATI  ·  AVTOMATIK TEKSHIRUV YOQILGAN".to_string()
        };
        cv.text(
            Txt::new(
                status_title,
                text::MONO,
                16.0,
                ux + 46.0,
                uy + 22.0,
                if update.is_some() || updating { [148, 242, 178, 255] } else { [214, 224, 178, 240] },
            )
            .weight(600),
        );

        let status_sub = if let Some(msg) = checking {
            msg.to_string()
        } else if let Some(u) = update {
            if u.notes.trim().is_empty() {
                "Pastdagi «YANGILASH» tugmasini bosing — yangi versiya avtomatik o'rnatiladi.".to_string()
            } else {
                u.notes.clone()
            }
        } else {
            "Yangi kompyuter versiyasi chiqishi bilan shu oynadan bir bosishda yangilab olishingiz mumkin.".to_string()
        };
        cv.text(
            Txt::new(status_sub, text::MR, 19.0, ux + 24.0, uy + 52.0, [186, 198, 166, 230])
                .wrap(uw - 48.0)
                .line(25.0)
                .clip([ux + 20.0, uy + 48.0, ux + uw - 20.0, uy + uh - 10.0]),
        );

        // Progress bar during download
        if updating {
            let pbx = ux + 24.0;
            let pby = uy + uh - 18.0;
            let pbw = uw - 48.0;
            cv.flat(Quad::flat(pbx, pby, pbw, 7.0, rgba(0x283624, 0.9)).rounded(3.5));
            cv.flat(Quad::flat(pbx, pby, pbw * progress.clamp(0.02, 1.0), 7.0, rgb(0x52e088)).rounded(3.5));
        }

        // CRT glass scanlines, inset shadow, reflection
        cv.mask = None;
        over.mask = Some((tube, 34.0));
        over.flat(Quad::scan2(tx0, ty0, tw, th, 0.10, 0.03));
        over.flat(Quad::inset(tx0, ty0, tw, th, 34.0, 26.0, [0.0, 0.0, 0.0, 0.65]));
        over.flat(Quad::arc_light(tx0, ty0, tw, th, [tx0 + tw * 0.48, ty0 - th * 1.15], th * 1.48, 42.0, 0.42, [1.0, 1.0, 1.0, 0.032]));
        over.flat(Quad::rim(tx0, ty0, tw, th, 34.0, 1.6, [1.0, 1.0, 1.0, 0.10], [0.0, 0.0, 0.0, 0.45]));
        over.mask = None;

        // 4. Bottom control deck: two big tactile keys docked in recessed tray
        let deck_y = 824.0;
        let deck_h = 136.0;
        cv.flat(Quad::flat(96.0, deck_y, STAGE_W - 192.0, deck_h, rgb(0x0d0f13)).rounded(30.0));
        cv.flat(Quad::inset(96.0, deck_y, STAGE_W - 192.0, deck_h, 30.0, 12.0, [0.0, 0.0, 0.0, 0.72]));
        cv.flat(Quad::rim(96.0, deck_y, STAGE_W - 192.0, deck_h, 30.0, 1.2, [0.0, 0.0, 0.0, 0.55], [1.0, 1.0, 1.0, 0.08]));

        let btn_w = (STAGE_W - 192.0 - 44.0) * 0.5;
        let btn_h = 104.0;
        let btn_y = deck_y + 16.0;

        // Button 1: Telegram channel
        let tg_r = [112.0, btn_y, 112.0 + btn_w, btn_y + btn_h];
        self.hits.push((tg_r, SunsetBtn::Telegram));
        let tg_hov = cursor.0 >= tg_r[0] && cursor.0 <= tg_r[2] && cursor.1 >= tg_r[1] && cursor.1 <= tg_r[3];
        let tg_dn = pressed == Some(SunsetBtn::Telegram);
        draw_hardware_key(
            &mut cv,
            &mut bloom,
            tg_r,
            tg_hov,
            tg_dn,
            [0.24, 0.86, 0.52],
            pulse,
            "YANGILIKLARNI KUZATISH",
            "t.me/kawaii_uz_official  ·  Telegram kanal",
            false,
        );

        // Button 2: Check for updates / Install new version
        let up_x = 112.0 + btn_w + 20.0;
        let up_r = [up_x, btn_y, up_x + btn_w, btn_y + btn_h];
        self.hits.push((up_r, SunsetBtn::UpdateOrCheck));
        let up_hov = cursor.0 >= up_r[0] && cursor.0 <= up_r[2] && cursor.1 >= up_r[1] && cursor.1 <= up_r[3];
        let up_dn = pressed == Some(SunsetBtn::UpdateOrCheck);
        let (up_title, up_sub, up_led, up_accent) = if updating {
            (
                format!("YUKLAB OLINMOQDA… {}%", (progress * 100.0).round() as u32),
                "O'rnatish tugagach yangi ilova o'zi ochiladi".to_string(),
                [0.28, 0.94, 0.54],
                true,
            )
        } else if let Some(u) = update {
            (
                format!("YANGI VERSIYANI O'RNATISH (v{})", u.version),
                "Yuklab olish va avtomatik yangilash".to_string(),
                [0.24, 0.96, 0.50],
                true,
            )
        } else {
            (
                "YANGILANISHNI TEKSHIRISH".to_string(),
                "Yangi kompyuter versiyasi chiqqanini tekshirish".to_string(),
                [0.95, 0.72, 0.24],
                false,
            )
        };
        draw_hardware_key(
            &mut cv,
            &mut bloom,
            up_r,
            up_hov,
            up_dn,
            up_led,
            pulse,
            &up_title,
            &up_sub,
            up_accent,
        );

        // Footer
        cv.text(
            Txt::new(
                "KAWAII RADIO  ·  KAWAII.UZ  ·  @KAWAII_UZ_OFFICIAL",
                text::MONO,
                16.0,
                STAGE_W * 0.5,
                1002.0,
                [112, 118, 130, 220],
            )
            .align(Align::Center),
        );

        // Toast overlay
        if let Some((msg, at)) = toast {
            if at.elapsed().as_secs_f32() < 3.0 {
                let tw_box = (msg.chars().count() as f32 * 13.5 + 64.0).clamp(260.0, 960.0);
                let tx = (STAGE_W - tw_box) * 0.5;
                let ty = 782.0;
                over.flat(Quad::flat(tx + 3.0, ty + 4.0, tw_box, 42.0, [0.0, 0.0, 0.0, 0.45]).rounded(10.0));
                over.flat(Quad::flat(tx, ty, tw_box, 42.0, [0.64, 0.73, 0.54, 0.97]).rounded(10.0));
                over.text(
                    Txt::new(msg, text::VT, 26.0, STAGE_W * 0.5, ty + 7.0, [30, 38, 22, 255])
                        .align(Align::Center),
                );
            }
        }

        let texts = cv.texts.into_iter().chain(over.texts).collect();
        (cv.batches, over.batches, bloom, texts)
    }
}

#[allow(clippy::too_many_arguments)]
fn draw_hardware_key(
    cv: &mut Canvas,
    bloom: &mut Vec<Quad>,
    r: [f32; 4],
    hover: bool,
    down: bool,
    led: [f32; 3],
    pulse: f32,
    title: &str,
    sub: &str,
    accent: bool,
) {
    let shift = if down { 3.0 } else { 0.0 };
    let (x, y, w, h) = (r[0], r[1] + shift, r[2] - r[0], r[3] - r[1]);

    // Drop shadow beneath physical key
    if !down {
        cv.flat(Quad::flat(x, y + 6.0, w, h, [0.0, 0.0, 0.0, 0.55]).rounded(20.0));
    }

    let (top_c, bot_c) = if accent {
        if down {
            (rgb(0x1b3324), rgb(0x16291d))
        } else if hover {
            (rgb(0x284d35), rgb(0x1d3a27))
        } else {
            (rgb(0x22412d), rgb(0x183021))
        }
    } else if down {
        (rgb(0x1d2026), rgb(0x191b20))
    } else if hover {
        (rgb(0x2f333d), rgb(0x23262e))
    } else {
        (rgb(0x282b34), rgb(0x1e2027))
    };

    cv.flat(Quad::grad(x, y, w, h, top_c, bot_c, true).rounded(20.0));
    cv.flat(Quad::rim(
        x,
        y,
        w,
        h,
        20.0,
        1.4,
        if accent { rgba(0x6af09c, if hover { 0.45 } else { 0.28 }) } else { [1.0, 1.0, 1.0, if hover { 0.22 } else { 0.12 }] },
        [0.0, 0.0, 0.0, 0.55],
    ));

    // LED indicator on the left of the key
    let lx = x + 38.0;
    let ly = y + h * 0.5;
    bloom.push(Quad::flat(lx - 7.0, ly - 7.0, 14.0, 14.0, [led[0], led[1], led[2], 0.35 * pulse]).rounded(7.0));
    cv.light(Quad::glow(lx, ly, 16.0, [led[0], led[1], led[2], 0.5 * pulse]));
    cv.flat(Quad::flat(lx - 6.0, ly - 6.0, 12.0, 12.0, [led[0], led[1], led[2], 1.0]).rounded(6.0));
    cv.flat(Quad::flat(lx - 3.0, ly - 3.5, 4.0, 4.0, [1.0, 1.0, 1.0, 0.78]).rounded(2.0));

    cv.text(
        Txt::new(title, text::BAR, 26.0, x + 68.0, y + 22.0, [242, 246, 250, 255])
            .weight(600),
    );
    cv.text(
        Txt::new(sub, text::MONO, 16.0, x + 68.0, y + 60.0, [160, 170, 182, 230]),
    );
    cv.text(
        Txt::new("›", text::BAR, 36.0, x + w - 42.0, y + 30.0, [210, 218, 228, if hover { 255 } else { 180 }])
            .weight(600),
    );
}
