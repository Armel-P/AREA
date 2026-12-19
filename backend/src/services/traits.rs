use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

#[derive(Serialize, Clone, Copy)]
pub struct OAuthConfig {
    pub auth_url: &'static str,
    pub token_url: &'static str,
    pub scopes: &'static [&'static str],
}

pub struct ServiceCtx {
    pub user_id: Uuid,
    pub access_token: Option<String>,
    pub http: reqwest::Client,
}
impl ServiceCtx {
    pub fn token(&self) -> Result<&str, ServiceError> {
        self.access_token.as_deref().ok_or(ServiceError::NotConnected)
    }
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ParamOption { pub value: String, pub label: String }
impl ParamOption {
    pub fn new(value: impl Into<String>, label: impl Into<String>) -> Self {
        Self { value: value.into(), label: label.into() }
    }
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ParamSpec {
    pub name: &'static str,
    #[serde(rename = "type")]
    pub param_type: &'static str,
    pub optional: bool,
    #[serde(rename = "enum", skip_serializing_if = "Option::is_none")]
    pub options: Option<Vec<ParamOption>>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub default: Option<Value>,
}
impl ParamSpec {
    pub fn required(name: &'static str, param_type: &'static str) -> Self {
        Self { name, param_type, optional: false, options: None, default: None }
    }
}

#[derive(Serialize, Clone)]
pub struct FunctionSpec {
    pub id: &'static str,
    pub name: &'static str,
    pub description: &'static str,
    pub params: Vec<ParamSpec>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub outputs: Vec<&'static str>,
}
impl FunctionSpec {
    pub fn new(id: &'static str, name: &'static str, description: &'static str, params: Vec<ParamSpec>) -> Self {
        Self { id, name, description, params, outputs: Vec::new() }
    }

    pub fn with_outputs(mut self, outputs: Vec<&'static str>) -> Self {
        self.outputs = outputs;
        self
    }
}

#[derive(Serialize, Clone, Default)]
pub struct ServiceSpec {
    pub acts: Vec<FunctionSpec>,
    pub reacts: Vec<FunctionSpec>,
}

#[derive(Debug, thiserror::Error)]
pub enum ServiceError {
    #[error("unknown function: {0}")]
    UnknownFunction(String),
    #[error("invalid params: {0}")]
    InvalidParams(String),
    #[error("service not connected")]
    NotConnected,
    #[error("service is already active")]
    AlreadyActive,
    #[error("service is not active")]
    NotActive,
    #[error("internal error: {0}")]
    Internal(String),
    #[error("upstream error: {0}")]
    Upstream(String),
    #[error(transparent)]
    Http(#[from] reqwest::Error),
}

#[async_trait]
pub trait Service: Send + Sync + 'static {
    fn name(&self) -> &'static str;
    fn label(&self) -> &'static str;

    fn services(&self) -> ServiceSpec;

    fn auth(&self) -> Option<OAuthConfig> { None }
    async fn identify(&self, _http: &reqwest::Client, _access_token: &str) -> Result<(String, Value), ServiceError> {
        Err(ServiceError::InvalidParams("provider does not support OAuth".into()))
    }

    async fn execute_act(&self, ctx: &ServiceCtx, function_id: &str, params: Value) -> Result<Value, ServiceError>;

    async fn execute_react(&self, ctx: &ServiceCtx, function_id: &str, input: Value) -> Result<bool, ServiceError>;

    fn validate_function_config(&self, _kind: &str, _function_id: &str, _config: &Value) -> Result<(), ServiceError> { Ok(()) }

    fn describe(&self) -> Value {
        json!({ "name": self.name(), "label": self.label(), "auth_required": self.auth().is_some(), "services": self.services() })
    }
}
