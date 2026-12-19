use serde::{Serialize, Deserialize};
use utoipa::{IntoParams, ToSchema};
use chrono::{DateTime, Utc};
use diesel::{prelude::*, pg::Pg};
use uuid::Uuid;
use serde_json::Value;

#[derive(Serialize, ToSchema)]
pub struct MessageResponse {
    pub message: String,
}

#[derive(Serialize, ToSchema)]
pub struct BoolResponse {
    pub value: bool,
}

#[derive(Serialize, ToSchema)]
pub struct IntResponse {
    pub value: i64,
}

#[derive(Serialize, ToSchema)]
pub struct UserInfo {
    pub id: Uuid,
    pub admin_level: bool,
    pub mail: String,
    pub name: String,
}
#[derive(Serialize, ToSchema)]
pub struct TokenResponse {
    pub access_token: String,
    pub user: UserInfo,
}

#[derive(Queryable, Selectable, Serialize, ToSchema)]
#[diesel(table_name = crate::schema::users)]
#[diesel(check_for_backend(Pg))]
pub struct UserInfoExt {
    pub id: Uuid,
    pub admin_level: bool,
    pub active: bool,
    pub mail: String,
    pub name: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Deserialize, ToSchema)]
pub struct RegisterRequest {
    pub mail: String,
    pub name: String,
    pub password: String,
}

#[derive(Deserialize, ToSchema)]
pub struct VerifyRequest {
    pub token: String,
}

#[derive(Deserialize, ToSchema)]
pub struct LoginRequest {
    pub mail: String,
    pub password: String,
}
pub type LoginResponse = TokenResponse;


pub type JwtResponse = TokenResponse;

pub type DisconnectResponse = MessageResponse;

pub type DeleteResponse = MessageResponse;

#[derive(Deserialize, ToSchema)]
pub struct SavePageSetupRequest {
    /// Omit to create a new setup; provide an existing ID to update it.
    pub id: Option<Uuid>,
    pub name: String,
    /// JSON graph containing Act/React nodes and their links.
    pub config: Value,
}

#[derive(Deserialize, IntoParams)]
pub struct ServiceUrlInfo {
    pub service: String,
}

#[derive(Deserialize)]
pub struct OAuthCallbackQuery {
    pub code: Option<String>,
    pub state: String,
    pub error: Option<String>,
}

#[derive(Serialize, ToSchema)]
pub struct ConnectUrlResponse {
    pub url: String,
}

#[derive(Serialize, ToSchema)]
pub struct ConnectedResponse {
    pub connected: bool,
}

#[derive(Deserialize, ToSchema)]
pub struct UserRangeRequest {
    pub begin: i64,
    pub end: i64,
    pub active: Option<bool>,
}

#[derive(Deserialize, IntoParams)]
#[into_params(parameter_in = Query)]
pub struct UserCountQuery {
    pub active: Option<bool>,
}

#[derive(Deserialize, ToSchema)]
pub struct SearchUsersRequest {
    pub search: String,
    pub limit: i64,
    pub active: Option<bool>,
}
