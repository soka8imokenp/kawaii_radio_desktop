use base64::{engine::general_purpose::STANDARD, Engine};
use minisign_verify::{PublicKey, Signature};
use std::{error::Error, fs, path::Path};

fn main() -> Result<(), Box<dyn Error>> {
    // Python fayl nomlari va SHA-256 qiymatlarini oldindan tekshiradi.
    let mut args = std::env::args().skip(1);
    let key = args.next().ok_or("kalit")?;
    let version = args.next().ok_or("versiya")?;
    let public = PublicKey::decode(&String::from_utf8(STANDARD.decode(key)?)?)?;
    let mut count = 0;
    for line in std::io::stdin().lines() {
        let line = line?;
        let (name, encoded) = line.split_once('\t').ok_or("fayl va imzo")?;
        let bytes = fs::read(Path::new("../dist").join(name))?;
        let sig = Signature::decode(&String::from_utf8(STANDARD.decode(encoded)?)?)?;
        public.verify(&bytes, &sig, false)?;
        let signed = sig
            .trusted_comment()
            .split('\t')
            .find_map(|s| s.strip_prefix("version:"));
        if signed != Some(version.as_str()) {
            return Err(format!("Imzolangan versiya mos kelmadi: {name}").into());
        }
        println!("OK {name}");
        count += 1;
    }
    if count == 0 {
        return Err("Imzolar topilmadi".into());
    }
    Ok(())
}
