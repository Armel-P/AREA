use std::{collections::{HashMap, HashSet}, sync::Arc, time::Duration};

use dashmap::DashMap;
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::watch;
use uuid::Uuid;

use crate::{
    db::DbPool,
    services::{connection::valid_access_token, registry::Registry, traits::{ServiceCtx, ServiceError}},
    structs::db::PageSetup,
};

#[derive(Debug, Deserialize)]
pub struct PageSetupConfig {
    #[serde(default)]
    pub nodes: Vec<FunctionNode>,
    #[serde(default)]
    pub links: Vec<FunctionLink>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct FunctionNode {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub service: String,
    pub function: String,
    #[serde(default)]
    pub config: Value,
}

#[derive(Debug, Clone, Deserialize)]
pub struct FunctionLink {
    pub from: LinkEndpoint,
    pub to: LinkEndpoint,
}

#[derive(Debug, Clone, Deserialize)]
pub struct LinkEndpoint {
    pub node: String,
    #[serde(default)]
    pub output: Option<String>,
    #[serde(default)]
    pub input: Option<String>,
}

#[derive(Clone, Default)]
pub struct ServiceManager {
    running: Arc<DashMap<(Uuid, Uuid), watch::Sender<bool>>>,
}

impl ServiceManager {
    pub fn new() -> Self { Self::default() }

    pub async fn activate(
        &self,
        setup: PageSetup,
        db: DbPool,
        registry: Registry,
        http: reqwest::Client,
    ) -> Result<(), ServiceError> {
        let config: PageSetupConfig = serde_json::from_value(setup.config.clone())
            .map_err(|e| ServiceError::InvalidParams(format!("invalid page setup config: {e}")))?;
        validate_config(&config, &registry)?;

        let key = (setup.user_id, setup.id);
        if self.running.contains_key(&key) {
            return Err(ServiceError::AlreadyActive);
        }

        for node in &config.nodes {
            let service = registry.get(&node.service).ok_or_else(|| ServiceError::UnknownFunction(node.service.clone()))?;
            if let Some(auth) = service.auth() {
                let mut conn = db.get().await.map_err(|e| ServiceError::Internal(e.to_string()))?;
                valid_access_token(&mut conn, &http, service.name(), &auth, setup.user_id).await?;
            }
        }

        let (stop_tx, stop_rx) = watch::channel(false);
        match self.running.entry(key) {
            dashmap::mapref::entry::Entry::Occupied(_) => return Err(ServiceError::AlreadyActive),
            dashmap::mapref::entry::Entry::Vacant(entry) => { entry.insert(stop_tx); }
        }
        let setup_id = setup.id;
        let user_id = setup.user_id;
        tokio::spawn(async move {
            run_setup(user_id, setup_id, config, db, registry, http, stop_rx).await;
        });
        Ok(())
    }

    pub fn deactivate(&self, user_id: Uuid, setup_id: Uuid) -> Result<(), ServiceError> {
        let key = (user_id, setup_id);
        let Some((_, sender)) = self.running.remove(&key) else { return Err(ServiceError::NotActive); };
        let _ = sender.send(true);
        Ok(())
    }

    pub fn is_active(&self, user_id: Uuid, setup_id: Uuid) -> bool {
        self.running.contains_key(&(user_id, setup_id))
    }

    pub fn deactivate_user(&self, user_id: Uuid) {
        let setup_ids: Vec<Uuid> = self.running.iter()
            .filter(|entry| entry.key().0 == user_id)
            .map(|entry| entry.key().1)
            .collect();
        for setup_id in setup_ids { let _ = self.deactivate(user_id, setup_id); }
    }
}

pub fn validate_config(config: &PageSetupConfig, registry: &Registry) -> Result<(), ServiceError> {
    let mut nodes = HashMap::new();
    for node in &config.nodes {
        if node.id.trim().is_empty() || nodes.insert(node.id.as_str(), node).is_some() {
            return Err(ServiceError::InvalidParams("node IDs must be non-empty and unique".into()));
        }
        registry.validate_function(&node.service, &node.kind, &node.function, &node.config)?;
    }

    if !config.nodes.iter().any(|n| n.kind == "act") {
        return Err(ServiceError::InvalidParams("a page setup needs at least one Act".into()));
    }
    if config.links.is_empty() {
        return Err(ServiceError::InvalidParams("a page setup needs at least one Act-to-React link".into()));
    }

    for link in &config.links {
        let source = nodes.get(link.from.node.as_str()).ok_or_else(|| ServiceError::InvalidParams("link references an unknown source node".into()))?;
        let target = nodes.get(link.to.node.as_str()).ok_or_else(|| ServiceError::InvalidParams("link references an unknown destination node".into()))?;
        if source.kind.as_str() != "act" || target.kind.as_str() != "react" {
            return Err(ServiceError::InvalidParams("links must connect an Act to a React".into()));
        }
        if link.from.output.as_deref().is_some_and(|output| output != "json")
            || link.to.input.as_deref().is_some_and(|input| input != "json") {
            return Err(ServiceError::InvalidParams("workflow links must connect JSON outputs to JSON inputs".into()));
        }
        if let Some(template) = target.config.get("input_template") {
            if !template.is_object() {
                return Err(ServiceError::InvalidParams("reaction input_template must be a JSON object".into()));
            }
            let source_service = registry.get(&source.service)
                .ok_or_else(|| ServiceError::UnknownFunction(source.service.clone()))?;
            let outputs = source_service.services().acts.into_iter()
                .find(|function| function.id == source.function)
                .map(|function| function.outputs)
                .unwrap_or_default();
            let mut references = Vec::new();
            collect_template_references(template, &mut references)?;
            for reference in references {
                if !outputs.contains(&reference.as_str()) {
                    return Err(ServiceError::InvalidParams(format!(
                        "input template references undeclared trigger output '{reference}'"
                    )));
                }
            }
        }
    }

    for act in config.nodes.iter().filter(|node| node.kind == "act") {
        if !config.links.iter().any(|link| link.from.node.as_str() == act.id.as_str()) {
            return Err(ServiceError::InvalidParams(format!("Act node '{}' is not connected to a React", act.id)));
        }
    }
    Ok(())
}

fn collect_template_references(value: &Value, references: &mut Vec<String>) -> Result<(), ServiceError> {
    match value {
        Value::String(template) => {
            let mut rest = template.as_str();
            while let Some(start) = rest.find("{{") {
                rest = &rest[start + 2..];
                let Some(end) = rest.find("}}") else {
                    return Err(ServiceError::InvalidParams("input template has an unclosed '{{'".into()));
                };
                let path = rest[..end].trim();
                let Some(path) = path.strip_prefix("trigger.") else {
                    return Err(ServiceError::InvalidParams(
                        "input template references must start with 'trigger.'".into(),
                    ));
                };
                if path.is_empty() || path.contains('{') || path.contains('}') {
                    return Err(ServiceError::InvalidParams("input template contains an invalid JSON path".into()));
                }
                references.push(path.to_string());
                rest = &rest[end + 2..];
            }
            if rest.contains("}}") {
                return Err(ServiceError::InvalidParams("input template has an unmatched '}}'".into()));
            }
        }
        Value::Array(values) => {
            for item in values {
                collect_template_references(item, references)?;
            }
        }
        Value::Object(values) => {
            for item in values.values() {
                collect_template_references(item, references)?;
            }
        }
        _ => {}
    }
    Ok(())
}

fn lookup_trigger_path<'a>(trigger: &'a Value, path: &str) -> Option<&'a Value> {
    let mut value = trigger;
    for segment in path.split('.') {
        value = value.get(segment)?;
    }
    Some(value)
}

fn resolve_template_string(template: &str, trigger: &Value) -> Result<Value, ServiceError> {
    let trimmed = template.trim();
    if let Some(path) = trimmed.strip_prefix("{{").and_then(|value| value.strip_suffix("}}")) {
        let path = path.trim().strip_prefix("trigger.")
            .ok_or_else(|| ServiceError::InvalidParams("input template references must start with 'trigger.'".into()))?;
        return lookup_trigger_path(trigger, path).cloned()
            .ok_or_else(|| ServiceError::InvalidParams(format!("trigger JSON has no value at '{path}'")));
    }

    let mut rendered = String::new();
    let mut rest = template;
    while let Some(start) = rest.find("{{") {
        rendered.push_str(&rest[..start]);
        rest = &rest[start + 2..];
        let Some(end) = rest.find("}}") else {
            return Err(ServiceError::InvalidParams("input template has an unclosed '{{'".into()));
        };
        let path = rest[..end].trim().strip_prefix("trigger.")
            .ok_or_else(|| ServiceError::InvalidParams("input template references must start with 'trigger.'".into()))?;
        let value = lookup_trigger_path(trigger, path)
            .ok_or_else(|| ServiceError::InvalidParams(format!("trigger JSON has no value at '{path}'")))?;
        let text = match value {
            Value::String(text) => text.clone(),
            _ => value.to_string(),
        };
        rendered.push_str(&text);
        rest = &rest[end + 2..];
    }
    if rest.contains("}}") {
        return Err(ServiceError::InvalidParams("input template has an unmatched '}}'".into()));
    }
    rendered.push_str(rest);
    Ok(Value::String(rendered))
}

fn resolve_template(value: &Value, trigger: &Value) -> Result<Value, ServiceError> {
    match value {
        Value::String(template) => resolve_template_string(template, trigger),
        Value::Array(values) => values.iter()
            .map(|item| resolve_template(item, trigger))
            .collect::<Result<Vec<_>, _>>()
            .map(Value::Array),
        Value::Object(values) => values.iter()
            .map(|(key, item)| Ok((key.clone(), resolve_template(item, trigger)?)))
            .collect::<Result<serde_json::Map<_, _>, ServiceError>>()
            .map(Value::Object),
        other => Ok(other.clone()),
    }
}

async fn make_context(
    user_id: Uuid,
    service: &dyn crate::services::traits::Service,
    db: &DbPool,
    http: &reqwest::Client,
) -> Result<ServiceCtx, ServiceError> {
    let access_token = if let Some(auth) = service.auth() {
        let mut conn = db.get().await.map_err(|e| ServiceError::Internal(e.to_string()))?;
        Some(valid_access_token(&mut conn, http, service.name(), &auth, user_id).await?)
    } else { None };
    Ok(ServiceCtx { user_id, access_token, http: http.clone() })
}

async fn run_setup(
    user_id: Uuid,
    _setup_id: Uuid,
    config: PageSetupConfig,
    db: DbPool,
    registry: Registry,
    http: reqwest::Client,
    mut stop: watch::Receiver<bool>,
) {
    let acts: Vec<FunctionNode> = config.nodes.iter().filter(|n| n.kind == "act").cloned().collect();
    let nodes: HashMap<String, FunctionNode> = config.nodes.into_iter().map(|n| (n.id.clone(), n)).collect();
    let mut seen: HashMap<String, HashSet<String>> = HashMap::new();
    let mut baselined: HashSet<String> = HashSet::new();

    loop {
        if *stop.borrow() { break; }
        for act in &acts {
            let Some(provider) = registry.get(&act.service) else { continue; };
            let ctx = match make_context(user_id, provider.as_ref(), &db, &http).await {
                Ok(ctx) => ctx,
                Err(error) => { tracing::warn!("Act context failed ({}): {}", act.id, error); continue; }
            };
            let output = match registry.execute_act(&act.service, &ctx, &act.function, act.config.clone()).await {
                Ok(value) => value,
                Err(error) => { tracing::warn!("Act failed ({}): {}", act.id, error); continue; }
            };
            let events = output.as_array().cloned().unwrap_or_else(|| if output.is_null() { vec![] } else { vec![output] });
            if !baselined.contains(&act.id) {
                let keys = seen.entry(act.id.clone()).or_default();
                for event in events {
                    let key = event.get("id").map(Value::to_string).unwrap_or_else(|| event.to_string());
                    keys.insert(key);
                }
                baselined.insert(act.id.clone());
                continue;
            }
            for event in events {
                let event_key = event.get("id").map(Value::to_string).unwrap_or_else(|| event.to_string());
                let is_new = seen.entry(act.id.clone()).or_default().insert(event_key);
                if !is_new { continue; }
                for link in config.links.iter().filter(|l| l.from.node == act.id) {
                    let Some(react) = nodes.get(&link.to.node) else { continue; };
                    let Some(react_provider) = registry.get(&react.service) else { continue; };
                    let react_ctx = match make_context(user_id, react_provider.as_ref(), &db, &http).await {
                        Ok(ctx) => ctx,
                        Err(error) => { tracing::warn!("React context failed ({}): {}", react.id, error); continue; }
                    };
                    let input_event = match react.config.get("input_template") {
                        Some(template) => match resolve_template(template, &event) {
                            Ok(value) => value,
                            Err(error) => {
                                tracing::warn!("React input mapping failed ({}): {}", react.id, error);
                                continue;
                            }
                        },
                        None => event.clone(),
                    };
                    let mut react_config = react.config.clone();
                    if let Some(config) = react_config.as_object_mut() {
                        config.remove("input_template");
                    }
                    let input = json!({ "event": input_event, "config": react_config });
                    match registry.execute_react(&react.service, &react_ctx, &react.function, input).await {
                        Ok(true) => tracing::info!("React {} executed successfully", react.id),
                        Ok(false) => tracing::warn!("React {} reported failure", react.id),
                        Err(error) => tracing::warn!("React {} failed: {}", react.id, error),
                    }
                }

            }
        }
        tokio::select! {
            _ = tokio::time::sleep(Duration::from_secs(60)) => {},
            changed = stop.changed() => { if changed.is_err() || *stop.borrow() { break; } }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_workflow_node_type_from_api_json() {
        let node: FunctionNode = serde_json::from_value(json!({
            "id": "discord-trigger",
            "type": "act",
            "service": "discord",
            "function": "receive_messages",
            "config": {"channel_id": "123456"}
        })).unwrap();

        assert_eq!(node.kind, "act");
        assert_eq!(node.function, "receive_messages");
    }

    #[test]
    fn resolves_json_template_values_and_interpolated_strings() {
        let trigger = json!({
            "content": "hello",
            "author": {"username": "Alex"},
            "attachments": [{"url": "https://example.test/image.png"}]
        });
        let template = json!({
            "message": "From {{ trigger.author.username }}: {{ trigger.content }}",
            "attachments": "{{ trigger.attachments }}",
            "unchanged": 7
        });

        assert_eq!(
            resolve_template(&template, &trigger).unwrap(),
            json!({
                "message": "From Alex: hello",
                "attachments": [{"url": "https://example.test/image.png"}],
                "unchanged": 7
            })
        );
    }

    #[test]
    fn rejects_missing_or_unclosed_template_paths() {
        let trigger = json!({"content": "hello"});
        assert!(resolve_template(&json!("{{ trigger.author.username }}"), &trigger).is_err());
        assert!(collect_template_references(&json!("{{ trigger.content"), &mut Vec::new()).is_err());
        assert!(collect_template_references(&json!("{{ env.SECRET }}"), &mut Vec::new()).is_err());
    }
}
