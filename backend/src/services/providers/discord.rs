use async_trait::async_trait;
use serde_json::{json, Value};
use std::sync::LazyLock;
use crate::services::traits::{FunctionSpec, ParamSpec, Service, ServiceCtx, ServiceError, ServiceSpec};

pub struct Discord;

const DISCORD_SERVICE_NAME: &str = "discord";
const RECEIVE_MESSAGES: &str = "receive_messages";
const SEND_MESSAGE: &str = "send_message";

fn service_spec() -> &'static ServiceSpec {
    static SPEC: LazyLock<ServiceSpec> = LazyLock::new(|| ServiceSpec {
        acts: vec![FunctionSpec::new(
            RECEIVE_MESSAGES,
            "New message in channel",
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
            SEND_MESSAGE,
            "Send a message",
            "Send the triggering Discord message to the channel configured by DISCORD_WEBHOOK_URL.",
            vec![],
        )],
    });
    &SPEC
}

fn declared_function(kind: &str, function_id: &str) -> Option<&'static FunctionSpec> {
    match kind {
        "act" => service_spec().acts.iter().find(|function| function.id == function_id),
        "react" => service_spec().reacts.iter().find(|function| function.id == function_id),
        _ => None,
    }
}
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
    fn name(&self) -> &'static str { DISCORD_SERVICE_NAME }
    fn label(&self) -> &'static str { "Discord" }

    fn services(&self) -> ServiceSpec {
        service_spec().clone()
    }

    fn validate_function_config(&self, kind: &str, function_id: &str, config: &Value) -> Result<(), ServiceError> {
        let function = declared_function(kind, function_id)
            .ok_or_else(|| ServiceError::UnknownFunction(format!("{DISCORD_SERVICE_NAME}.{function_id}")))?;
        match function.id {
            RECEIVE_MESSAGES => {
                channel_id(config)?;
                let token = std::env::var("DISCORD_BOT_TOKEN")
                    .map_err(|_| ServiceError::InvalidParams("DISCORD_BOT_TOKEN must be configured before activation".into()))?;
                if token.trim().is_empty() {
                    return Err(ServiceError::InvalidParams("DISCORD_BOT_TOKEN cannot be empty".into()));
                }
            }
            SEND_MESSAGE => { webhook_url()?; }
            _ => {}
        }
        Ok(())
    }

    async fn execute_act(&self, ctx: &ServiceCtx, function_id: &str, params: Value) -> Result<Value, ServiceError> {
        if function_id != RECEIVE_MESSAGES {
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
        if function_id != SEND_MESSAGE {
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
