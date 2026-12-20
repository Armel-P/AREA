use actix_web::web;
use utoipa::OpenApi;
use crate::{
    structs::{
        db, requests
    }
};

mod about;
mod admin;
mod auth;
mod docs;
mod health;
mod services;
mod user;
pub mod helpers;

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(
        web::scope("/api")
        .service(about::about_json)
        .configure(admin::configure)
        .configure(auth::configure)
        .configure(docs::configure)
        .service(health::health)
        .configure(services::configure)
        .configure(user::configure)
    );
}

#[derive(OpenApi)]
#[openapi(
    paths(
        about::about_json,
        admin::is_admin, admin::is_active, admin::switch_active,
        admin::users_count, admin::users_list, admin::users_search,
        auth::register, auth::verify, auth::login, auth::get_jwt, auth::disconnect,
        health::health,
        services::connect_service, services::connect_callback, services::disconnect_service,
        services::is_connected, services::get_services,
        user::delete,
        user::save_page_setup_route,
        user::delete_page_setup_route,
        user::get_page_setup_route,
        user::get_page_setups_route,
        user::activate_page_setup_route,
        user::deactivate_page_setup_route,
    ),
    components(
        schemas(
            db::User, requests::UserInfo, db::UserSummary,
            db::RefreshToken,
            db::PageSetup, db::PageSetupSummary,         
            requests::TokenResponse,
            requests::MessageResponse, requests::BoolResponse, requests::IntResponse,
            requests::RegisterRequest, requests::VerifyRequest,
            requests::LoginRequest, requests::LoginResponse,
            requests::JwtResponse, requests::DisconnectResponse,
            requests::DeleteResponse,
            requests::SavePageSetupRequest,
            requests::UserRangeRequest, requests::SearchUsersRequest,
        )
    )
)]
pub struct ApiDoc;
