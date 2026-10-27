//! Synthetic supervisor fixture: no serial/network/device APIs, only owned QA files.
use std::{fs::{self,OpenOptions},io::{self,BufRead,Write},path::PathBuf,time::Duration};
fn main(){
 let args:Vec<String>=std::env::args().skip(1).collect();
 let value=|key:&str|args.windows(2).find(|p|p[0]==key).map(|p|p[1].clone());
 let profile=PathBuf::from(value("--profile").unwrap());let tag=value("--tag").unwrap_or("im2480".into());
 let _owner=if tag=="im2480"{fs::create_dir_all(profile.join("im2480")).unwrap();let f=OpenOptions::new().create(true).truncate(false).write(true).open(profile.join("im2480/owner.lock")).unwrap();f.try_lock().unwrap();Some(f)}else{None};
 let mut log=OpenOptions::new().create(true).append(true).open(profile.join("probe.log")).unwrap();
 writeln!(log,"{}\t{}\t{}",tag,std::process::id(),args.join("\t")).unwrap();log.sync_all().unwrap();
 if let Some(ms)=value("--exit-after-ms"){std::thread::sleep(Duration::from_millis(ms.parse().unwrap()));return;}
 for line in io::stdin().lock().lines(){if line.ok().as_deref()==Some("stop"){return;}}
}
