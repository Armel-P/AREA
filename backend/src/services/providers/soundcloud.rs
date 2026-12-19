use async_trait::async_trait;
use serde::de::DeserializeOwned;
use serde_json::{json, Value};

use crate::{constants::SOUNDCLOUD_API, services::traits::* , structs::soundcloud::ScMe};

pub struct SoundCloud;

impl SoundCloud {
    const CONFIG: OAuthConfig = OAuthConfig {
        auth_url: "https://secure.soundcloud.com/authorize",
        token_url: "https://secure.soundcloud.com/oauth/token",
        scopes: &[],
    };

    async fn get<T: DeserializeOwned>(http: &reqwest::Client, token: &str, url: &str) -> Result<T, ServiceError> {
        let resp = http.get(url)
            .header("Authorization", format!("OAuth {token}"))
            .header("accept", "application/json; charset=utf-8")
            .send().await?;
        if resp.status() == reqwest::StatusCode::UNAUTHORIZED { return Err(ServiceError::NotConnected); }
        Ok(resp.error_for_status()?.json().await?)
    }
}

#[async_trait]
impl Service for SoundCloud {
    fn name(&self) -> &'static str { "soundcloud" }
    fn label(&self) -> &'static str { "SoundCloud" }
    fn auth(&self) -> Option<OAuthConfig> { Some(Self::CONFIG) }

    fn services(&self) -> ServiceSpec {
        ServiceSpec {
            acts: vec![FunctionSpec::new(
                "new_activity", "New feed activity",
                "Polls the connected account's SoundCloud activity feed for new tracks, playlist/album activity and reposts.",
                vec![],
            )],
            reacts: vec![],
        }
    }

    async fn identify(&self, http: &reqwest::Client, token: &str) -> Result<(String, Value), ServiceError> {
        let me: ScMe = Self::get(http, token, &format!("{SOUNDCLOUD_API}/me")).await?;
        Ok((me.id.to_string(), json!({
            "username": me.username,
            "avatar_url": me.avatar_url,
            "permalink_url": me.permalink_url,
        })))
    }

    async fn execute_act(&self, ctx: &ServiceCtx, function_id: &str, _params: Value) -> Result<Value, ServiceError> {
        if function_id != "new_activity" {
            return Err(ServiceError::UnknownFunction(function_id.into()));
        }

        let url = format!("{SOUNDCLOUD_API}/me/feed?limit=50");
        let resp = ctx.http.get(url)
            .header("Authorization", format!("OAuth {}", ctx.token()?))
            .header("accept", "application/json; charset=utf-8")
            .send().await?;
        if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
            return Err(ServiceError::NotConnected);
        }

        let body: Value = resp.error_for_status()?.json().await?;
        let items = body.get("collection").and_then(Value::as_array)
            .or_else(|| body.as_array()).cloned().unwrap_or_default();

        let events: Vec<Value> = items.into_iter().map(|item| {
            let origin = item.get("origin").cloned().unwrap_or(Value::Null);
            let actor = item.get("actor").cloned().unwrap_or(Value::Null);
            let activity_type = item.get("type").and_then(Value::as_str).unwrap_or("activity");
            let created_at = item.get("created_at").cloned().unwrap_or(Value::Null);
            let origin_id = origin.get("id").cloned().unwrap_or(Value::Null);
            let id = item.get("id").cloned().unwrap_or_else(|| json!(format!("{}:{}:{}", activity_type, created_at, origin_id)));
            json!({
                "id": id,
                "type": activity_type,
                "created_at": created_at,
                "actor": actor,
                "origin": origin,
                "raw": item
            })
        }).collect();
        Ok(Value::Array(events))
    }

    async fn execute_react(&self, _ctx: &ServiceCtx, function_id: &str, _input: Value) -> Result<bool, ServiceError> {
        Err(ServiceError::UnknownFunction(function_id.into()))
    }
}
