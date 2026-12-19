use std::{collections::HashMap, sync::Arc};
use serde_json::Value;
use crate::services::{providers::{discord::Discord, soundcloud::SoundCloud}, traits::{Service, ServiceCtx, ServiceError}};

#[derive(Clone)]
pub struct Registry(Arc<HashMap<&'static str, Arc<dyn Service>>>);
impl Registry {
    pub fn new() -> Self {
        let services: Vec<Arc<dyn Service>> = vec![Arc::new(SoundCloud), Arc::new(Discord)];
        Self(Arc::new(services.into_iter().map(|s| (s.name(), s)).collect()))
    }
    pub fn get(&self, name: &str) -> Option<Arc<dyn Service>> { self.0.get(name).cloned() }
    pub fn all(&self) -> impl Iterator<Item = &Arc<dyn Service>> { self.0.values() }
    pub fn describe(&self) -> Value { Value::Array(self.all().map(|service| service.describe()).collect()) }
    fn registered_service(&self, provider: &str, kind: &str, function_id: &str) -> Result<Arc<dyn Service>, ServiceError> {
        let service = self.get(provider).ok_or_else(|| ServiceError::UnknownFunction(format!("unknown provider: {provider}")))?;
        let spec = service.services();
        let functions = match kind {
            "act" => spec.acts,
            "react" => spec.reacts,
            _ => return Err(ServiceError::InvalidParams(format!("unknown node type: {kind}"))),
        };
        if !functions.iter().any(|f| f.id == function_id) {
            return Err(ServiceError::UnknownFunction(format!("{provider}.{function_id}")));
        }
        Ok(service)
    }

    pub fn validate_function(&self, provider: &str, kind: &str, function_id: &str, config: &Value) -> Result<(), ServiceError> {
        let service = self.registered_service(provider, kind, function_id)?;
        service.validate_function_config(kind, function_id, config)
    }

    pub async fn execute_act(&self, provider: &str, ctx: &ServiceCtx, function_id: &str, params: Value) -> Result<Value, ServiceError> {
        let service = self.registered_service(provider, "act", function_id)?;
        service.execute_act(ctx, function_id, params).await
    }

    pub async fn execute_react(&self, provider: &str, ctx: &ServiceCtx, function_id: &str, input: Value) -> Result<bool, ServiceError> {
        let service = self.registered_service(provider, "react", function_id)?;
        service.execute_react(ctx, function_id, input).await
    }
}
