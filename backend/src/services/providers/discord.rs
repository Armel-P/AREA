use async_trait::async_trait;
use serde_json::{json, Value};
use crate::services::traits::*;

pub struct Discord;

#[async_trait]
impl Service for Discord {
    fn name(&self) -> &'static str { "discord" }
    fn label(&self) -> &'static str { "Discord" }

    fn services(&self) -> ServiceSpec {
        ServiceSpec {
            acts: vec![],
            reacts: vec![FunctionSpec::new(
                "send_message", "Send a message",
                "Format and send the incoming Act event to the Discord channel configured by DISCORD_WEBHOOK_URL.",
                vec![],
            )],
        }
    }

    fn validate_function_config(&self, kind: &str, function_id: &str, _config: &Value) -> Result<(), ServiceError> {
        if kind == "react" && function_id == "send_message" {
            let webhook = std::env::var("DISCORD_WEBHOOK_URL")
                .map_err(|_| ServiceError::InvalidParams("DISCORD_WEBHOOK_URL must be configured before activation".into()))?;
            let parsed = reqwest::Url::parse(&webhook)
                .map_err(|_| ServiceError::InvalidParams("DISCORD_WEBHOOK_URL is not a valid URL".into()))?;
            if parsed.scheme() != "https" || !matches!(parsed.host_str(), Some("discord.com") | Some("discordapp.com")) {
                return Err(ServiceError::InvalidParams("DISCORD_WEBHOOK_URL must be an HTTPS Discord webhook URL".into()));
            }
        }
        Ok(())
    }

    async fn execute_act(&self, _ctx: &ServiceCtx, function_id: &str, _params: Value) -> Result<Value, ServiceError> {
        Err(ServiceError::UnknownFunction(function_id.into()))
    }

    async fn execute_react(&self, ctx: &ServiceCtx, function_id: &str, input: Value) -> Result<bool, ServiceError> {
        if function_id != "send_message" {
            return Err(ServiceError::UnknownFunction(function_id.into()));
        }

        let content = input.get("content").and_then(Value::as_str)
            .map(str::to_owned)
            .unwrap_or_else(|| {
                let event = input.get("event").unwrap_or(&input);
                let kind = event.get("type").and_then(Value::as_str).unwrap_or("SoundCloud activity");
                let origin = event.get("origin").unwrap_or(&Value::Null);
                let title = origin.get("title").and_then(Value::as_str).unwrap_or("New activity");
                let permalink = origin.get("permalink_url").and_then(Value::as_str).unwrap_or("");
                format!("New SoundCloud activity ({kind}): **{title}**\n{permalink}")
            });

        if content.trim().is_empty() {
            return Err(ServiceError::InvalidParams("message content cannot be empty".into()));
        }
        let webhook = std::env::var("DISCORD_WEBHOOK_URL")
            .map_err(|_| ServiceError::Internal("DISCORD_WEBHOOK_URL is not configured".into()))?;
        let response = ctx.http.post(webhook).json(&json!({"content": content})).send().await?;
        Ok(response.status().is_success())
    }
}
