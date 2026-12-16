#![allow(unused)]

#[path = "../constants.rs"]
mod constants;

#[path = "../password.rs"]
mod password;

use password::hash_password;
use std::env;
use std::error::Error;

fn print_help() {
    println!("Usage:");
    println!("  cargo run --bin hash_password -- --hash <PASSWORD>");
    println!("  cargo run --bin hash_password -- --help");
}

fn main() -> Result<(), Box<dyn Error>> {
    let mut args = env::args().skip(1);

    match args.next().as_deref() {
        Some("-h") | Some("--help") => {
            print_help();
        }

        Some("--hash") => {
            let password = args.next().ok_or("Missing password after --hash")?;

            if args.next().is_some() {
                return Err("Unexpected extra arguments".into());
            }

            match hash_password(&password) {
                Ok(hash) => println!("{}", hash.replace('$', "$$")),
                Err(err) => return Err(format!("Failed to hash password: {}", err).into()),
            };
        }

        Some(argument) => {
            eprintln!("Unknown argument: {argument}");
            print_help();
            std::process::exit(1);
        }

        None => {
            print_help();
            std::process::exit(1);
        }
    }

    Ok(())
}
