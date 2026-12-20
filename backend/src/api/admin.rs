use actix_web::{HttpRequest, HttpResponse, Responder, http::StatusCode, middleware::from_fn,
    web, get, patch, post};
use uuid::Uuid;

use crate::{
    api::helpers::admin_check,
    db::DbPool,
    queries::users::{
        active_user, block_user, find_user_by_id, is_user_active,
        is_user_admin, count_users, list_users, search_users
    },
    structs::{
        db::{UserSummary},
        requests::{BoolResponse, MessageResponse, IntResponse, UserRangeRequest, UserCountQuery, SearchUsersRequest},
    },
    utils::http_err,
    middleware::{jwt_auth}
};

#[utoipa::path(
    get,
    path = "/api/admin/is_admin/{id}",
    responses(
        (status = 200, description = "Is admin", content_type = "application/json", body = BoolResponse),
        (status = 401, description = "Invalid bearer token", content_type = "application/json", body = MessageResponse),
        (status = 403, description = "You are not an admin", content_type = "application/json", body = MessageResponse),
        (status = 404, description = "User not found", content_type = "application/json", body = MessageResponse),
        (status = 500, description = "Internal server error", content_type = "application/json", body = MessageResponse)
    )
)]
#[get("/is_admin/{id}")]
pub async fn is_admin(
    req: HttpRequest,
    id: web::Path<Uuid>,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database"),
    };

    if let Err(err) = admin_check(&req, &mut conn).await {
        return err;
    }

    return match find_user_by_id(&mut conn, *id).await {
        Ok(Some(_)) => {
            match is_user_admin(&mut conn, *id).await {
                Ok(true) => HttpResponse::Ok().json(BoolResponse { value: true }),
                Ok(false) => HttpResponse::Ok().json(BoolResponse { value: false }),
                Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error"),
            }
        },
        Ok(None) => http_err(StatusCode::NOT_FOUND, "User not found"),
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error"),
    };
}

#[utoipa::path(
    get,
    path = "/api/admin/is_active/{id}",
    responses(
        (status = 200, description = "Is active", content_type = "application/json", body = BoolResponse),
        (status = 401, description = "Invalid bearer token", content_type = "application/json", body = MessageResponse),
        (status = 403, description = "You are not an admin", content_type = "application/json", body = MessageResponse),
        (status = 404, description = "User not found", content_type = "application/json", body = MessageResponse),
        (status = 500, description = "Internal server error", content_type = "application/json", body = MessageResponse)
    )
)]
#[get("/is_active/{id}")]
pub async fn is_active(
    req: HttpRequest,
    id: web::Path<Uuid>,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database"),
    };

    if let Err(err) = admin_check(&req, &mut conn).await {
        return err;
    }

    return match find_user_by_id(&mut conn, *id).await {
        Ok(Some(_)) => {
            match is_user_active(&mut conn, *id).await {
                Ok(true) => HttpResponse::Ok().json(BoolResponse { value: true }),
                Ok(false) => HttpResponse::Ok().json(BoolResponse { value: false }),
                Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error"),
            }
        },
        Ok(None) => http_err(StatusCode::NOT_FOUND, "User not found"),
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error"),
    };
}

#[utoipa::path(
    patch,
    path = "/api/admin/switch_active/{id}",
    responses(
        (status = 200, description = "Active switch successfully", content_type = "application/json", body = MessageResponse),
        (status = 401, description = "Invalid bearer token", content_type = "application/json", body = MessageResponse),
        (status = 403, description = "You are not an admin", content_type = "application/json", body = MessageResponse),
        (status = 404, description = "User not found", content_type = "application/json", body = MessageResponse),
        (status = 500, description = "Internal server error", content_type = "application/json", body = MessageResponse)
    )
)]
#[patch("/switch_active/{id}")]
pub async fn switch_active(
    req: HttpRequest,
    id: web::Path<Uuid>,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(StatusCode::INTERNAL_SERVER_ERROR, "Failed to connect to database"),
    };

    if let Err(err) = admin_check(&req, &mut conn).await {
        return err;
    }

    return match find_user_by_id(&mut conn, *id).await {
        Ok(Some(_)) => {
            match is_user_active(&mut conn, *id).await {
                Ok(true) => if block_user(&mut conn, *id).await.is_err() {
                    http_err(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
                } else {
                    HttpResponse::Ok().json(MessageResponse { message: "User blocked successfully".to_string() })
                },
                Ok(false) => if active_user(&mut conn, *id).await.is_err() {
                    http_err(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error")
                } else {
                    HttpResponse::Ok().json(MessageResponse { message: "User activated successfully".to_string() })
                },
                Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error"),
            }
        },
        Ok(None) => http_err(StatusCode::NOT_FOUND, "User not found"),
        Err(_) => http_err(StatusCode::INTERNAL_SERVER_ERROR, "Internal server error"),
    };
}

#[utoipa::path(
    get,
    path = "/api/admin/users/count",
    params(UserCountQuery),
    responses(
        (status = 200, description = "Successfuly retrieve users", content_type = "application/json", body = IntResponse),
        (status = 400, description = "Invalid user range", content_type = "application/json", body = MessageResponse),
        (status = 401, description = "Invalid bearer token", content_type = "application/json", body = MessageResponse),
        (status = 403, description = "You are not an admin", content_type = "application/json", body = MessageResponse),
        (status = 500, description = "Internal server error", content_type = "application/json", body = MessageResponse)
    )
)]

#[get("/count")]
pub async fn users_count(
    req: HttpRequest,
    query: web::Query<UserCountQuery>,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to connect to database",
        ),
    };

    if let Err(err) = admin_check(&req, &mut conn).await {
        return err;
    }

    match count_users(&mut conn, query.active).await {
        Ok(count) => HttpResponse::Ok().json(IntResponse { value: count }),
        Err(_) => http_err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Internal server error",
        ),
    }
}

#[utoipa::path(
    post,
    path = "/api/admin/users/list",
    request_body = UserRangeRequest,
    responses(
        (status = 200, description = "Successfuly retrieve users", content_type = "application/json", body = Vec<UserSummary>),
        (status = 400, description = "Invalid user range", content_type = "application/json", body = MessageResponse),
        (status = 401, description = "Invalid bearer token", content_type = "application/json", body = MessageResponse),
        (status = 403, description = "You are not an admin", content_type = "application/json", body = MessageResponse),
        (status = 500, description = "Internal server error", content_type = "application/json", body = MessageResponse)
    )
)]
#[post("/list")]
pub async fn users_list(
    req: HttpRequest,
    body: web::Json<UserRangeRequest>,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to connect to database",
        ),
    };

    if let Err(err) = admin_check(&req, &mut conn).await {
        return err;
    }

    if body.begin < 0 || body.end <= body.begin {
        return http_err(
            StatusCode::BAD_REQUEST,
            "Invalid user range",
        );
    }

    match list_users(&mut conn, body.begin, body.end, body.active).await {
        Ok(users) => HttpResponse::Ok().json(users),
        Err(_) => http_err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Internal server error",
        ),
    }
}

#[utoipa::path(
    post,
    path = "/api/admin/users/search",
    request_body = SearchUsersRequest,
    responses(
        (status = 200, description = "Successfuly retrieve users", content_type = "application/json", body = Vec<UserSummary>),
        (status = 400, description = "Invalid user range", content_type = "application/json", body = MessageResponse),
        (status = 401, description = "Invalid bearer token", content_type = "application/json", body = MessageResponse),
        (status = 403, description = "You are not an admin", content_type = "application/json", body = MessageResponse),
        (status = 500, description = "Internal server error", content_type = "application/json", body = MessageResponse)
    )
)]
#[post("/search")]
pub async fn users_search(
    req: HttpRequest,
    body: web::Json<SearchUsersRequest>,
    db: web::Data<DbPool>,
) -> impl Responder {
    let mut conn = match db.get().await {
        Ok(conn) => conn,
        Err(_) => return http_err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to connect to database",
        ),
    };

    if let Err(err) = admin_check(&req, &mut conn).await {
        return err;
    }

    match search_users(&mut conn, body.search.clone(), body.limit, body.active).await {
        Ok(users) => HttpResponse::Ok().json(users),
        Err(_) => http_err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Internal server error",
        ),
    }
}

pub fn configure(cfg: &mut web::ServiceConfig) {
    cfg.service(
        web::scope("/admin")
            .wrap(from_fn(jwt_auth))
            .service(is_admin)
            .service(is_active)
            .service(switch_active)
            .service(web::scope("/users")
                .service(users_count)
                .service(users_list)
                .service(users_search)
        )
    ); 
}
