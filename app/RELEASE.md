# Kawaii Radio 0.9.0 ni chiqarish

Studio 7 manbasi `app/` da. `native/` katalogidagi 0.8.5 eski mijoz uchun.
Reliz uchun ikkita repo kerak — `soka8imokenp/kawaii_radio_desktop` va `syntxme/kawaii-radio`.
Ikkalasida ham `develop` ni tekshirib, reliz vaqti kelganda `main` ga birlashtiring.
Saytni chiqarish va R2 ga fayllarni yuklash alohida bajariladi.
Barcha paketlarni bir xil kod va versiyadan oling. Avval sinov kompyuterlarida
Windows va Linux da eski mijozdan yangilashni, macOS da DMG dan o‘rnatishni sinang.

## Paketlar

Tauri CLI 2.12.4 (yoki `signer sign --app-version` ni qo‘llaydigan yangi versiya),
Rust, Python 3.9+ va Node.js 22+ kerak. Buyruqlar repo ildizidan bajariladi.

1. `node app/test-updates.mjs` bilan yangilanish oynasini tekshiring.
2. Windows x64 da `python app/release.py` yordamida NSIS paketini yig‘ing.
3. Linux x86_64 yoki WSL2 da `bash app/release_linux.sh` yordamida
   AppImage, DEB va RPM paketlarini yig‘ing. Tauri Linux kutubxonalari,
   WebKitGTK 4.1, rsync va RPM vositalari kerak.
4. Mac da Xcode, `aarch64-apple-darwin` va `x86_64-apple-darwin` Rust
   targetlarini tayyorlang. `APPLE_SIGNING_IDENTITY` ga Developer ID Application
   nomini, `KR_NOTARY_PROFILE` ga notarytool Keychain profilini bering.
   `bash app/release_macos.sh` ikkala arxitekturani bitta ilovaga birlashtiradi,
   Apple tasdig‘ini oladi, DMG va yangilash arxivi ichidagi fayllarni solishtiradi.
   `python3 app/prepare_release.py --check-mac dist` bilan tekshiring.
5. Barcha fayllarni reliz kompyuteridagi `dist/` ga to‘plang.
   Mac dan `-universal.dmg`, `-universal.app.tar.gz` va `-universal.sha256`
   kerak. Yopiq kalitni ko‘chirmang. Tayyor paketlarni Git ga qo‘shmang.

## Imzo va nashr

Windows da `KR_UPDATER_KEY` ga mavjud yangilash kaliti yo‘lini bering
(standart joyi `%USERPROFILE%\kawaii-keys\desk-updater.key`).
Reliz kompyuterida Wrangler 4 (`npm install -g wrangler@4`) va `kawaii-radio`
R2 omboriga yozish huquqi kerak. `wrangler whoami` orqali hisobni tekshiring.
Quyidagi buyruqlar mahalliy imzolarni va versiyani tekshiradi.

```powershell
python app/prepare_release.py --prepare "Kawaii Radio 0.9.0 — yangi dizayn va macOS uchun ilova"
python app/prepare_release.py --verify
```

Faqat reliz tasdiqlangach quyidagilarni bajaring.

1. Saytni `syntxme/kawaii-radio` dagi `deploy/README.md` bo‘yicha chiqaring.
   Sayt DMG manzilini bevosita desktop manifestidan ham oladi. Paket versiyasi
   va haqiqiy hajmi mos kelganda Mac tugmasi chiqadi. Worker o‘zgarishi shart emas.
2. Desktop repoda `powershell -File native/publish.ps1`. Imzolar qaytadan
   tekshiriladi, olti fayl va Linux skripti yuklanadi. Eng oxirida
   `desk/latest.json` yangilanadi. Ikkala Mac arxitekturasi bir xil tar.gz oladi.
3. [Manifest](https://radio.kawaii.uz/files/desk/latest.json),
   [Windows va Linux paketlari](https://radio.kawaii.uz/download/info) va
   [sayt](https://radio.kawaii.uz/apps) orqali versiya, beshta yuklash tugmasi
   va SHA-256 qiymatlarini solishtiring. Kesh yangilanishi uch daqiqagacha davom etishi mumkin.
4. GitHub orqali yangilanadigan eng eski mijozlar uchun R2 tekshirilgach
   aynan o‘sha `dist/latest.json` ni alohida tasdiq bilan `main` ga kiriting.
   Bir xil versiya fayllarini almashtirmang. Tuzatish uchun versiyani oshiring.

## Apple sertifikatisiz mahalliy sinov

`KR_LOCAL_TEST=1 bash app/release_macos.sh` mahalliy ad-hoc imzo qo‘yadi.
Bunda `.local.sha256` hosil bo‘ladi. macOS yuklab olingan ilovani bloklashi mumkin.
Standart nashr bunday to‘plamni qabul qilmaydi. Agar reliz egasi Apple tasdig‘isiz
tarqatishga alohida rozilik bersa, tayyorlash va tekshirishda `--adhoc-mac`,
nashrda `-AdHocMac` talab qilinadi. Yangilash kaliti bilan imzolash har doim majburiy.
