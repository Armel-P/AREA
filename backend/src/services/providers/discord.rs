use async_trait::async_trait;
use serde_json::{json, Value};
use crate::services::traits::{FunctionSpec, ParamSpec, Service, ServiceCtx, ServiceError, ServiceSpec};

pub struct Discord;

fn channel_id(config: &Value) -> Result<&str, ServiceError> {
    let id = config.get("channel_id").and_then(Value::as_str)
        .ok_or_else(|| ServiceError::InvalidParams("channel_id must be a Discord channel ID".into()))?;
    if id.parse::<u64>().is_err() || id == "0" {
        return Err(ServiceError::InvalidParams("channel_id must be a numeric Discord channel ID".into()));
    }
    Ok(id)
}

fn webhook_url() -> Result<String, ServiceError> {
    let webhook = std::env::var("DISCORD_WEBHOOK_URL")
        .map_err(|_| ServiceError::InvalidParams("DISCORD_WEBHOOK_URL must be configured before activation".into()))?;
    let parsed = reqwest::Url::parse(&webhook)
        .map_err(|_| ServiceError::InvalidParams("DISCORD_WEBHOOK_URL is not a valid URL".into()))?;
    if parsed.scheme() != "https" || !matches!(parsed.host_str(), Some("discord.com") | Some("discordapp.com")) {
        return Err(ServiceError::InvalidParams("DISCORD_WEBHOOK_URL must be an HTTPS Discord webhook URL".into()));
    }
    Ok(webhook)
}

fn message_content(event: &Value) -> String {
    let author = event.get("author").and_then(|author| author.get("username"))
        .and_then(Value::as_str).unwrap_or("Unknown user");
    let body = event.get("content").and_then(Value::as_str).unwrap_or("");
    let attachments = event.get("attachments").and_then(Value::as_array)
        .map(|items| items.iter()
            .filter_map(|item| item.get("url").and_then(Value::as_str))
            .collect::<Vec<_>>().join("\n"))
        .unwrap_or_default();
    let body = if body.is_empty() { attachments.as_str() } else { body };
    if body.is_empty() {
        return String::new();
    }
    let message = format!("New Discord message from **{author}**:\n{body}");
    message.chars().take(2000).collect()
}

#[async_trait]
impl Service for Discord {
    fn name(&self) -> &'static str { "discord" }
    fn label(&self) -> &'static str { "Discord" }

    fn services(&self) -> ServiceSpec {
        ServiceSpec {
            acts: vec![FunctionSpec::new(
                "receive_messages", "New message in channel",
                "Polls a Discord channel for new messages. Bot and webhook messages are ignored.",
                vec![ParamSpec::required("channel_id", "string")],
            ).with_outputs(vec![
                "id",
                "channel_id",
                "content",
                "timestamp",
                "author.id",
                "author.username",
                "author.global_name",
                "attachments",
            ])],
            reacts: vec![FunctionSpec::new(
                "send_message", "Send a message",
                "Send the triggering Discord message to the channel configured by DISCORD_WEBHOOK_URL.",
                vec![],
            )],
        }
    }

    fn validate_function_config(&self, kind: &str, function_id: &str, config: &Value) -> Result<(), ServiceError> {
        match (kind, function_id) {
            ("act", "receive_messages") => {
                channel_id(config)?;
                let token = std::env::var("DISCORD_BOT_TOKEN")
                    .map_err(|_| ServiceError::InvalidParams("DISCORD_BOT_TOKEN must be configured before activation".into()))?;
                if token.trim().is_empty() {
                    return Err(ServiceError::InvalidParams("DISCORD_BOT_TOKEN cannot be empty".into()));
                }
            }
            ("react", "send_message") => { webhook_url()?; }
            _ => {}
        }
        Ok(())
    }

    async fn execute_act(&self, ctx: &ServiceCtx, function_id: &str, params: Value) -> Result<Value, ServiceError> {
        if function_id != "receive_messages" {
            return Err(ServiceError::UnknownFunction(function_id.into()));
        }
        let channel = channel_id(&params)?;
        let token = std::env::var("DISCORD_BOT_TOKEN")
            .map_err(|_| ServiceError::Internal("DISCORD_BOT_TOKEN is not configured".into()))?;
        if token.trim().is_empty() {
            return Err(ServiceError::Internal("DISCORD_BOT_TOKEN is empty".into()));
        }
        let response = ctx.http.get(format!("https://discord.com/api/v10/channels/{channel}/messages"))
            .header(reqwest::header::AUTHORIZATION, format!("Bot {token}"))
            .query(&[("limit", "100")])
            .send().await?;
        let messages: Vec<Value> = response.error_for_status()?.json().await?;
        let mut messages: Vec<Value> = messages.into_iter()
            .filter(|message| {
                message.get("webhook_id").is_none()
                    && message.get("author").and_then(|author| author.get("bot"))
                        .and_then(Value::as_bool) != Some(true)
            })
            .map(|message| json!({
                "id": message.get("id").cloned().unwrap_or(Value::Null),
                "channel_id": message.get("channel_id").cloned().unwrap_or(Value::Null),
                "content": message.get("content").cloned().unwrap_or(Value::Null),
                "timestamp": message.get("timestamp").cloned().unwrap_or(Value::Null),
                "author": {
                    "id": message.pointer("/author/id").cloned().unwrap_or(Value::Null),
                    "username": message.pointer("/author/username").cloned().unwrap_or(Value::Null),
                    "global_name": message.pointer("/author/global_name").cloned().unwrap_or(Value::Null),
                },
                "attachments": message.get("attachments").and_then(Value::as_array)
                    .map(|items| items.iter().map(|item| json!({
                        "id": item.get("id").cloned().unwrap_or(Value::Null),
                        "filename": item.get("filename").cloned().unwrap_or(Value::Null),
                        "url": item.get("url").cloned().unwrap_or(Value::Null),
                        "content_type": item.get("content_type").cloned().unwrap_or(Value::Null),
                    })).collect::<Vec<_>>())
                    .unwrap_or_default(),
            }))
            .collect();
        messages.sort_by(|left, right| {
            let left_id = left.get("id").and_then(Value::as_str).and_then(|id| id.parse::<u64>().ok());
            let right_id = right.get("id").and_then(Value::as_str).and_then(|id| id.parse::<u64>().ok());
            left_id.cmp(&right_id)
        });
        Ok(Value::Array(messages))
    }

    async fn execute_react(&self, ctx: &ServiceCtx, function_id: &str, input: Value) -> Result<bool, ServiceError> {
        if function_id != "send_message" {
            return Err(ServiceError::UnknownFunction(function_id.into()));
        }

        let event = input.get("event").unwrap_or(&input);
        let content = if event.get("author").is_some() {
            message_content(event)
        } else {
            event.get("content").and_then(Value::as_str)
                .map(str::to_owned)
                .unwrap_or_default()
        };

        if content.trim().is_empty() {
            return Err(ServiceError::InvalidParams("message content cannot be empty".into()));
        }
        let webhook = webhook_url()
            .map_err(|_| ServiceError::Internal("DISCORD_WEBHOOK_URL is not configured or invalid".into()))?;
        ctx.http.post(webhook)
            .json(&json!({"content": content, "allowed_mentions": {"parse": []}}))
            .send().await?
            .error_for_status()?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn discord_declares_a_message_trigger_and_send_reaction() {
        let spec = Discord.services();
        assert_eq!(spec.acts[0].id, "receive_messages");
        assert_eq!(spec.acts[0].params[0].name, "channel_id");
        assert!(spec.acts[0].outputs.contains(&"author.username"));
        assert_eq!(spec.reacts[0].id, "send_message");
    }

    #[test]
    fn channel_id_must_be_a_nonzero_numeric_id() {
        assert_eq!(channel_id(&json!({"channel_id": "123456"})).unwrap(), "123456");
        assert!(channel_id(&json!({"channel_id": "not-a-channel"})).is_err());
        assert!(channel_id(&json!({"channel_id": "0"})).is_err());
    }

    #[test]
    fn reaction_formats_and_caps_discord_messages() {
        let content = message_content(&json!({
            "author": {"username": "Alex"},
            "content": "Hello"
        }));
        assert_eq!(content, "New Discord message from **Alex**:\nHello");

        let long = message_content(&json!({
            "author": {"username": "Alex"},
            "content": "x".repeat(2200)
        }));
        assert_eq!(long.chars().count(), 2000);
    }
}
