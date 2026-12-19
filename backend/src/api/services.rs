use actix_web::{delete, get, http::StatusCode, middleware::from_fn, post, web, HttpRequest, HttpResponse, Responder};
use std::time::Instant;

use crate::{
    api::helpers::get_refresh_token,
    constants::{FRONT_URL, STATE_TTL},
    db::DbPool,
    middleware::jwt_auth,
    queries::oauth_connections::{delete_oauth_connection, insert_oauth_connection, oauth_connection_exists},
    services::{oauth, registry::Registry, traits::ServiceError, connection::enc},
    structs::{oauth::{ClientCreds, NewOauthConnection, PendingAuth, PendingAuths}, requests::{ConnectUrlResponse, ConnectedResponse, MessageResponse, OAuthCallbackQuery, ServiceUrlInfo}},
    utils::{http_err, redirect},
};

#[utoipa::path(
    post,
    path = "/api/services/connect/{service}",
    params(ServiceUrlInfo),
    responses(
        (status = 200, body = ConnectUrlResponse),
        (status = 400, body = MessageResponse),
        (status = 404, body = MessageResponse),
        (status = 409, body = MessageResponse)
    ),
    security(("bearer_auth" = []))
)]
#[post("/connect/{service}")]
pub async fn connect_service(
    registry: web::Data<Registry>, pending: web::Data<PendingAuths>, req: HttpRequest,
    path: web::Path<ServiceUrlInfo>, db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(c) => c,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database")
    };
    let auth = match get_refresh_token(&req, &mut conn).await {
        Ok(t) => t,
        Err(e) => return e
    };
    let name = path.into_inner().service;
    let service = match registry.get(&name) {
        Some(s) => s,
        None => return http_err(StatusCode::NOT_FOUND, "Unknown service")
    };
    let Some(cfg) = service.auth() else {
        return http_err(StatusCode::BAD_REQUEST, "This service does not use OAuth")
    };
    match oauth_connection_exists(&mut conn, auth.user_id, &name).await {
        Ok(false) => {}, Ok(true) => return http_err(StatusCode::CONFLICT, "Already connected"),
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to check connection"),
    }
    let creds = match ClientCreds::from_env(&name) {
        Ok(c) => c,
        Err(e) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, &e.to_string())
    };
    let state = oauth::random_string(24);
    let (verifier, challenge) = oauth::new_pkce();
    pending.retain(|_, v| v.created_at.elapsed() < STATE_TTL);
    pending.insert(state.clone(), PendingAuth {
        user_id: auth.user_id,
        service: name,
        code_verifier: verifier,
        created_at: Instant::now()
    });
    HttpResponse::Ok().json(ConnectUrlResponse { url: oauth::authorize_url(&cfg, &creds, &state, &challenge) })
}

#[utoipa::path(
    get,
    path = "/api/services/connect/{service}/callback",
    params(ServiceUrlInfo),
    responses(
        (status = 302, description = "OAuth callback")
    )
)]
#[get("/connect/{service}/callback")]
pub async fn connect_callback(
    registry: web::Data<Registry>, pending: web::Data<PendingAuths>, db: web::Data<DbPool>,
    http: web::Data<reqwest::Client>, path: web::Path<ServiceUrlInfo>, query: web::Query<OAuthCallbackQuery>,
) -> HttpResponse {
    let name = path.into_inner().service;
    let fail = |why: &str| redirect(format!("{FRONT_URL}/profile?error={why}"));
    let Some((_, pa)) = pending.remove(&query.state) else { return fail("invalid_state") };
    if pa.service != name || pa.created_at.elapsed() > STATE_TTL { return fail("invalid_state"); }
    if query.error.is_some() { return fail("denied"); }
    let Some(code) = query.code.as_deref() else { return fail("missing_code") };
    match finish_connection(&registry, &db, http.get_ref(), pa, code).await {
        Ok(()) => redirect(format!("{FRONT_URL}/profile?connected={name}")),
        Err(e) => { tracing::error!("oauth callback failed: {e}"); fail("exchange_failed") }
    }
}

async fn finish_connection(registry: &Registry, db: &DbPool, http: &reqwest::Client, pa: PendingAuth, code: &str) -> Result<(), ServiceError> {
    let service = registry.get(&pa.service).ok_or_else(|| ServiceError::Internal("unknown service".into()))?;
    let cfg = service.auth().ok_or_else(|| ServiceError::InvalidParams("provider does not use OAuth".into()))?;
    let creds = ClientCreds::from_env(&pa.service)?;
    let tok = oauth::exchange_code(http, &cfg, &creds, code, &pa.code_verifier).await?;
    let (provider_user_id, metadata) = service.identify(http, &tok.access_token).await?;
    let mut conn = db.get().await.map_err(|e| ServiceError::Internal(e.to_string()))?;
    insert_oauth_connection(&mut conn, NewOauthConnection {
        user_id: pa.user_id, provider: pa.service, provider_user_id,
        access_token: enc(&tok.access_token)?, refresh_token: tok.refresh_token.as_deref().map(enc).transpose()?,
        expires_at: tok.expires_at(), metadata,
    }).await.map_err(|e| ServiceError::Internal(e.to_string()))?;
    Ok(())
}

#[utoipa::path(get,
    path = "/api/services/connected/{service}",
    params(ServiceUrlInfo),
    responses(
        (status = 200, body = ConnectedResponse),
        (status = 404, body = MessageResponse)),
    security(("bearer_auth" = [])))]
#[get("/connected/{service}")]
pub async fn is_connected(registry: web::Data<Registry>, req: HttpRequest, path: web::Path<ServiceUrlInfo>, db: web::Data<DbPool>) -> impl Responder {
    let mut conn = match db.get().await { Ok(c) => c, Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database") };
    let auth = match get_refresh_token(&req, &mut conn).await { Ok(t) => t, Err(e) => return e };
    let name = path.into_inner().service;
    let service = match registry.get(&name) { Some(s) => s, None => return http_err(StatusCode::NOT_FOUND, "Unknown service") };
    if service.auth().is_none() {
        let spec = service.services();
        let configured = spec.reacts.first()
            .map(|function| service.validate_function_config("react", function.id, &serde_json::Value::Null).is_ok())
            .unwrap_or(true);
        return HttpResponse::Ok().json(ConnectedResponse { connected: configured });
    }
    match oauth_connection_exists(&mut conn, auth.user_id, &name).await {
        Ok(connected) => HttpResponse::Ok().json(ConnectedResponse { connected }),
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to check connection"),
    }
}

#[utoipa::path(
    delete,
    path = "/api/services/connect/{service}",
    params(ServiceUrlInfo),
    responses(
        (status = 204)
    ),
    security(("bearer_auth" = []))
)]
#[delete("/connect/{service}")]
pub async fn disconnect_service(req: HttpRequest, path: web::Path<ServiceUrlInfo>, db: web::Data<DbPool>) -> impl Responder {
    let mut conn = match db.get().await { Ok(c) => c, Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database") };
    let auth = match get_refresh_token(&req, &mut conn).await { Ok(t) => t, Err(e) => return e };
    match delete_oauth_connection(&mut conn, auth.user_id, &path.into_inner().service).await {
        Ok(()) => HttpResponse::NoContent().finish(),
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to disconnect"),
    }
}

#[utoipa::path(
    get,
    path = "/api/services",
    responses(
        (status = 200, description = "Documentation for all registered services")
    ),
    security(("bearer_auth" = []))
)]
pub async fn get_services(registry: web::Data<Registry>) -> impl Responder {
    HttpResponse::Ok().json(registry.describe())
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(web::scope("/services")
        .service(connect_callback)
        .service(web::scope("").wrap(from_fn(jwt_auth))
            .service(connect_service)
            .service(disconnect_service)
            .service(is_connected)
            .route("", web::get().to(get_services))));
}
