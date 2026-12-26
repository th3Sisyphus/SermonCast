use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BackgroundSpec {
    pub kind: String, // "solid" | "gradient" | "image"
    pub value: String,
    #[serde(default)]
    pub text_color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SlideContent {
    #[serde(default)]
    pub badge: Option<String>,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub subtitle: Option<String>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub secondary_body: Option<String>,
    #[serde(default)]
    pub footer: Option<String>,
    #[serde(default)]
    pub background: Option<BackgroundSpec>,
    #[serde(default)]
    pub align: Option<String>, // "center" | "left"
    #[serde(default)]
    pub media_kind: Option<String>, // "image" | "iframe" | "countdown"
    #[serde(default)]
    pub media_src: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectorTheme {
    pub bg_kind: String, // "gradient" | "solid" | "image"
    pub bg_value: String,
    pub text_color: String,
    pub accent_color: String,
    pub font_family: String, // "sans" | "serif" | "mono"
    pub font_scale: f64,
    pub auto_fit: bool,
    pub fade_transition: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ProjectionState {
    pub active_view: String, // "hymns" | "sermon" | "bible" | "outline" | "slides"
    pub screen_mode: String, // "live" | "blank" | "standby"
    #[serde(default)]
    pub current: Option<SlideContent>,
    #[serde(default)]
    pub next: Option<SlideContent>,
    pub standby_title: String,
    pub standby_subtitle: String,
    #[serde(default)]
    pub countdown_target: Option<String>,
    #[serde(default)]
    pub theme: Option<ProjectorTheme>,
    #[serde(default)]
    pub revision: u64,
}

impl Default for ProjectionState {
    fn default() -> Self {
        Self {
            active_view: "sermon".into(),
            screen_mode: "standby".into(),
            current: None,
            next: None,
            standby_title: "SermonCast".into(),
            standby_subtitle: "Selamat Beribadah".into(),
            countdown_target: None,
            theme: None,
            revision: 0,
        }
    }
}

pub struct SharedProjection(pub Mutex<ProjectionState>);

#[tauri::command]
pub fn get_projection_state(state: State<SharedProjection>) -> Result<ProjectionState, String> {
    let guard = state.0.lock().map_err(|e| e.to_string())?;
    Ok(guard.clone())
}

#[tauri::command]
pub fn set_projection_state(
    app: AppHandle,
    state: State<SharedProjection>,
    next_state: ProjectionState,
) -> Result<(), String> {
    {
        let mut guard = state.0.lock().map_err(|e| e.to_string())?;
        *guard = next_state.clone();
    }
    app.emit("projection:update", &next_state)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn projection_state_camelcase_roundtrip() {
        let state = ProjectionState {
            active_view: "sermon".into(),
            screen_mode: "live".into(),
            current: Some(SlideContent {
                badge: Some("KHOTBAH".into()),
                title: Some("Kasih Yang Sejati".into()),
                subtitle: Some("Yohanes 3:16".into()),
                body: None,
                secondary_body: None,
                footer: Some("Kebaktian Sabat".into()),
                background: Some(BackgroundSpec {
                    kind: "gradient".into(),
                    value: "linear-gradient(135deg, #0f172a, #0c4a6e)".into(),
                    text_color: Some("#f8fafc".into()),
                }),
                align: Some("center".into()),
                media_kind: None,
                media_src: None,
            }),
            next: None,
            standby_title: "SermonCast".into(),
            standby_subtitle: "Selamat Beribadah".into(),
            countdown_target: None,
            theme: Some(ProjectorTheme {
                bg_kind: "gradient".into(),
                bg_value: "linear-gradient(145deg, #0b192c 0%, #102a43 55%, #0f172a 100%)".into(),
                text_color: "#f8fafc".into(),
                accent_color: "#7dd3fc".into(),
                font_family: "sans".into(),
                font_scale: 1.0,
                auto_fit: true,
                fade_transition: true,
            }),
            revision: 3,
        };

        let json = serde_json::to_string(&state).unwrap();
        assert!(json.contains("\"activeView\""));
        assert!(json.contains("\"screenMode\""));
        assert!(json.contains("\"standbyTitle\""));
        assert!(json.contains("\"fadeTransition\""));
        let decoded: ProjectionState = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded, state);
    }
}
