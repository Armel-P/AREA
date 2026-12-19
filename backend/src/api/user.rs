use actix_web::{HttpRequest, HttpResponse, Responder, http::StatusCode, web, delete, post, get,
    middleware::from_fn};
use uuid::Uuid;

use crate::{
    db::DbPool,
    services::{manager::{validate_config, PageSetupConfig, ServiceManager}, registry::Registry, traits::ServiceError},
    structs::{
        db::{PageSetup, PageSetupSummary},
        requests::{MessageResponse, DeleteResponse, SavePageSetupRequest},
    },
    utils::{http_err, remove_refresh_token_cookie},
    queries::{
        users::{delete_user},
        page_setups::{save_page_setup, get_page_setup, delete_page_setup, get_page_setups}
    },
    middleware::{jwt_auth},
    api::helpers::get_refresh_token
};

#[utoipa::path(
    delete,
    path = "/api/user/delete",
    responses(
        (status = 200, description = "Successfully deleted", content_type = "application/json", body = DeleteResponse),
        (status = 401, description = "Invalid bearer token", content_type = "application/json", body = MessageResponse),
        (status = 500, description = "Internal server error", content_type = "application/json", body = MessageResponse)
    ),
    security(("bearer_auth" = []))
)]
#[delete("/delete")]
pub async fn delete(
    req: HttpRequest,
    db: web::Data<DbPool>
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database"),
    };

    let refresh_token = match get_refresh_token(&req, &mut conn).await {
        Ok(token_struct) => token_struct,
        Err(http_err) => return http_err
    };

    if delete_user(&mut conn, refresh_token.user_id).await.is_err() {
        return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to disconnect user");
    } // Just delete user, postgre manage the cascade

    let cookie_remover = remove_refresh_token_cookie();

    HttpResponse::Ok()
        .cookie(cookie_remover)
        .json(DeleteResponse { message: "User successfully deleted".to_string() })
}


#[utoipa::path(
    post,
    path = "/api/user/page-setup/save",
    request_body = SavePageSetupRequest,
    responses(
        (status = 200, description = "Page setup created or updated", body = PageSetup),
        (status = 400, description = "Invalid workflow config", body = MessageResponse),
        (status = 401, description = "Invalid bearer token", body = MessageResponse),
        (status = 404, description = "Page setup does not exist or does not belong to user", body = MessageResponse),
        (status = 500, description = "Internal server error", body = MessageResponse)
    ),
    security(("bearer_auth" = []))
)]
#[post("/save")]
pub async fn save_page_setup_route(
    body: web::Json<SavePageSetupRequest>,
    req: HttpRequest,
    db: web::Data<DbPool>,
    registry: web::Data<Registry>,
) -> impl Responder {
    let config: PageSetupConfig = match serde_json::from_value(body.config.clone()) {
        Ok(config) => config,
        Err(error) => return http_err(StatusCode::BAD_REQUEST, &format!("Invalid workflow config: {error}")),
    };
    if let Err(error) = validate_config(&config, &registry) {
        return http_err(StatusCode::BAD_REQUEST, &error.to_string());
    }

    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database"),
    };

    let refresh_token = match get_refresh_token(&req, &mut conn).await {
        Ok(token_struct) => token_struct,
        Err(http_err) => return http_err,
    };

    match save_page_setup(
        &mut conn,
        refresh_token.user_id,
        body.id,
        body.name.trim().to_string(),
        body.config.clone(),
    ).await {
        Ok(setup) => HttpResponse::Ok().json(setup),
        Err(diesel::result::Error::NotFound) => {
            http_err(StatusCode::NOT_FOUND, "Page setup not found")
        }
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to save page setup"),
    }
}

#[utoipa::path(
    delete,
    path = "/api/user/page-setup/delete/{id}",
    params(("id" = Uuid, Path, description = "Page setup ID")),
    responses(
        (status = 200, description = "Page setup deleted", body = DeleteResponse),
        (status = 401, description = "Invalid bearer token", body = MessageResponse),
        (status = 404, description = "Page setup not found", body = MessageResponse),
        (status = 500, description = "Internal server error", body = MessageResponse)
    ),
    security(("bearer_auth" = []))
)]
#[delete("/delete/{id}")]
pub async fn delete_page_setup_route(
    id: web::Path<Uuid>,
    req: HttpRequest,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database"),
    };

    let refresh_token = match get_refresh_token(&req, &mut conn).await {
        Ok(token_struct) => token_struct,
        Err(http_err) => return http_err,
    };

    match delete_page_setup(&mut conn, refresh_token.user_id, id.into_inner()).await {
        Ok(true) => HttpResponse::Ok().json(DeleteResponse {
            message: "Page setup successfully deleted".to_string(),
        }),
        Ok(false) => http_err(StatusCode::NOT_FOUND, "Page setup not found"),
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to delete page setup"),
    }
}

#[utoipa::path(
    get,
    path = "/api/user/page-setup/{id}",
    params(("id" = Uuid, Path, description = "Page setup ID")),
    responses(
        (status = 200, description = "Page setup", body = PageSetup),
        (status = 401, description = "Invalid bearer token", body = MessageResponse),
        (status = 404, description = "Page setup not found", body = MessageResponse),
        (status = 500, description = "Internal server error", body = MessageResponse)
    ),
    security(("bearer_auth" = []))
)]
#[get("/{id}")]
pub async fn get_page_setup_route(
    id: web::Path<Uuid>,
    req: HttpRequest,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database"),
    };

    let refresh_token = match get_refresh_token(&req, &mut conn).await {
        Ok(token_struct) => token_struct,
        Err(http_err) => return http_err,
    };

    match get_page_setup(&mut conn, refresh_token.user_id, id.into_inner()).await {
        Ok(setup) => HttpResponse::Ok().json(setup),
        Err(diesel::result::Error::NotFound) => http_err(StatusCode::NOT_FOUND, "Page setup not found"),
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch page setup"),
    }
}

#[utoipa::path(
    get,
    path = "/api/user/page-setup",
    responses(
        (status = 200, description = "IDs and names of the user's page setups", body = [PageSetupSummary]),
        (status = 401, description = "Invalid bearer token", body = MessageResponse),
        (status = 500, description = "Internal server error", body = MessageResponse)
    ),
    security(("bearer_auth" = []))
)]
pub async fn get_page_setups_route(
    req: HttpRequest,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database"),
    };

    let refresh_token = match get_refresh_token(&req, &mut conn).await {
        Ok(token_struct) => token_struct,
        Err(http_err) => return http_err,
    };

    match get_page_setups(&mut conn, refresh_token.user_id).await {
        Ok(setups) => HttpResponse::Ok().json(setups),
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch page setups"),
    }
}

#[utoipa::path(
    post,
    path = "/api/user/page-setup/{id}/activate",
    params(("id" = Uuid, Path, description = "Page setup ID")),
    responses(
        (status = 200, description = "Page setup activated", body = MessageResponse),
        (status = 400, body = MessageResponse), (status = 404, body = MessageResponse)
    ),
    security(("bearer_auth" = []))
)]
#[post("/{id}/activate")]
pub async fn activate_page_setup_route(
    id: web::Path<Uuid>, req: HttpRequest, db: web::Data<DbPool>,
    manager: web::Data<ServiceManager>, registry: web::Data<Registry>, http: web::Data<reqwest::Client>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(c) => c,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database")
    };
    let auth = match get_refresh_token(&req, &mut conn).await {
        Ok(t) => t,
        Err(e) => return e
    };
    let setup = match get_page_setup(&mut conn, auth.user_id, id.into_inner()).await {
        Ok(setup) => setup,
        Err(diesel::result::Error::NotFound) => return http_err(StatusCode::NOT_FOUND, "Page setup not found"),
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch page setup"),
    };
    match manager.activate(setup, db.get_ref().clone(), registry.get_ref().clone(), http.get_ref().clone()).await {
        Ok(()) => HttpResponse::Ok().json(MessageResponse { message: "Page setup activated".into() }),
        Err(ServiceError::AlreadyActive) => http_err(StatusCode::CONFLICT, "Page setup is already active"),
        Err(ServiceError::NotConnected) => http_err(StatusCode::CONFLICT, "A required provider is not connected"),
        Err(ServiceError::Internal(message)) => http_err(StatusCode::INTERNAL_SERVER_ERROR, &message),
        Err(ServiceError::Http(error)) => http_err(StatusCode::BAD_GATEWAY, &error.to_string()),
        Err(ServiceError::Upstream(message)) => http_err(StatusCode::BAD_GATEWAY, &message),
        Err(error) => http_err(StatusCode::BAD_REQUEST, &error.to_string()),
    }
}

#[utoipa::path(
    post,
    path = "/api/user/page-setup/{id}/deactivate",
    params(("id" = Uuid, Path, description = "Page setup ID")),
    responses(
        (status = 200, description = "Page setup deactivated", body = MessageResponse),
        (status = 404, body = MessageResponse)
    ),
    security(("bearer_auth" = []))
)]
#[post("/{id}/deactivate")]
pub async fn deactivate_page_setup_route(
    id: web::Path<Uuid>, req: HttpRequest, db: web::Data<DbPool>, manager: web::Data<ServiceManager>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(c) => c,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database")
    };
    let auth = match get_refresh_token(&req, &mut conn).await {
        Ok(t) => t,
        Err(e) => return e
    };
    let setup_id = id.into_inner();
    match get_page_setup(&mut conn, auth.user_id, setup_id).await {
        Ok(_) => {},
        Err(diesel::result::Error::NotFound) => return http_err(StatusCode::NOT_FOUND, "Page setup not found"),
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to fetch page setup"),
    }
    match manager.deactivate(auth.user_id, setup_id) {
        Ok(()) => HttpResponse::Ok().json(MessageResponse { message: "Page setup deactivated".into() }),
        Err(ServiceError::NotActive) => http_err(StatusCode::CONFLICT, "Page setup is not active"),
        Err(error) => http_err(StatusCode::INTERNAL_SERVER_ERROR, &error.to_string()),
    }
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(
        web::scope("/user")
            .wrap(from_fn(jwt_auth))
            .service(delete)
            .service(
                web::scope("/page-setup")
                    .service(save_page_setup_route)
                    .service(delete_page_setup_route)
                    .service(get_page_setup_route)
                    .service(activate_page_setup_route)
                    .service(deactivate_page_setup_route)
                    .route("", web::get().to(get_page_setups_route)),
            ),
    );
}

#[cfg(test)]
mod tests {
    use actix_web::{http::StatusCode, test, web, App};

    use super::configure;

    #[actix_web::test]
    async fn activation_routes_are_registered_and_require_authentication() {
        let app = test::init_service(
            App::new()
                .app_data(web::Data::new(Vec::<u8>::new()))
                .configure(configure),
        )
        .await;

        for action in ["activate", "deactivate"] {
            let request = test::TestRequest::post()
                .uri(&format!(
                    "/user/page-setup/00000000-0000-0000-0000-000000000001/{action}"
                ))
                .to_request();
            let error = test::try_call_service(&app, request).await.unwrap_err();
            assert_eq!(error.as_response_error().status_code(), StatusCode::UNAUTHORIZED);
        }
    }
}
