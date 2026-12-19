use chrono::{Duration, Utc};
use diesel_async::AsyncPgConnection;
use uuid::Uuid;

use crate::{
    crypto::{encrypt, decrypt},
    queries::oauth_connections::{find_oauth_connection, tokens_update},
    services::{
        oauth,
        traits::{OAuthConfig, ServiceError},
    },
    structs::{oauth::ClientCreds},
};

pub fn enc(s: &str) -> Result<String, ServiceError> {
    encrypt(s).map_err(|e| ServiceError::Internal(e.to_string()))
}

pub fn dec(s: &str) -> Result<String, ServiceError> {
    decrypt(s).map_err(|e| ServiceError::Internal(e.to_string()))
}

fn db_err(e: diesel::result::Error) -> ServiceError {
    ServiceError::Internal(e.to_string())
}

pub async fn valid_access_token(
    conn: &mut AsyncPgConnection,
    http: &reqwest::Client,
    name: &str,
    cfg: &OAuthConfig,
    user_id: Uuid,
) -> Result<String, ServiceError> {
    let row = find_oauth_connection(conn, user_id, name)
        .await
        .map_err(db_err)?
        .ok_or(ServiceError::NotConnected)?;

    if row.expires_at - Duration::seconds(60) > Utc::now() {
        return dec(&row.access_token);
    }

    let refresh_token = row.refresh_token.as_deref().map(dec).transpose()?
        .ok_or(ServiceError::NotConnected)?;
    let creds = ClientCreds::from_env(name)?;
    let fresh = oauth::refresh(http, cfg, &creds, &refresh_token).await?;

    tokens_update(
        conn,
        row.id,
        enc(&fresh.access_token)?,
        fresh.refresh_token.as_deref().map(enc).transpose()?,
        fresh.expires_at(),
    )
    .await
    .map_err(db_err)?;

    Ok(fresh.access_token)
}
