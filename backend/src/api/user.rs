use actix_web::{HttpRequest, HttpResponse, Responder, http::StatusCode, web, delete, post, get,
    middleware::from_fn};
use uuid::Uuid;

use crate::{
    db::DbPool,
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
) -> impl Responder {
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
                    .route("", web::get().to(get_page_setups_route)),
            ),
    );
}
