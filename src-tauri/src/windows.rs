use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, WebviewUrl,
    WebviewWindowBuilder, WindowEvent,
};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonitorInfo {
    pub index: usize,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    pub scale_factor: f64,
    pub is_primary: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DisplayStatus {
    pub projector_open: bool,
    pub stage_open: bool,
}

fn is_same_monitor(a: &Monitor, b: &Monitor) -> bool {
    a.name() == b.name() && a.position() == b.position() && a.size() == b.size()
}

pub fn current_display_status(app: &AppHandle) -> DisplayStatus {
    DisplayStatus {
        projector_open: app.get_webview_window("projector").is_some(),
        stage_open: app.get_webview_window("stage").is_some(),
    }
}

#[tauri::command]
pub fn list_monitors(app: AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let primary = app.primary_monitor().map_err(|e| e.to_string())?;
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    Ok(monitors
        .into_iter()
        .enumerate()
        .map(|(index, m)| {
            let is_primary = primary
                .as_ref()
                .map(|p| is_same_monitor(p, &m))
                .unwrap_or(index == 0);
            MonitorInfo {
                index,
                name: m
                    .name()
                    .cloned()
                    .unwrap_or_else(|| format!("Monitor {}", index + 1)),
                width: m.size().width,
                height: m.size().height,
                x: m.position().x,
                y: m.position().y,
                scale_factor: m.scale_factor(),
                is_primary,
            }
        })
        .collect())
}

#[tauri::command]
pub fn get_display_status(app: AppHandle) -> DisplayStatus {
    current_display_status(&app)
}

fn pick_monitor(
    monitors: &[Monitor],
    primary: Option<&Monitor>,
    kind: &str,
    monitor_index: Option<usize>,
) -> Option<(Monitor, bool)> {
    if let Some(idx) = monitor_index {
        let m = monitors.get(idx)?;
        let is_primary = primary
            .map(|p| is_same_monitor(p, m))
            .unwrap_or(idx == 0);
        return Some((m.clone(), is_primary));
    }

    let non_primary: Vec<&Monitor> = monitors
        .iter()
        .filter(|m| primary.map(|p| !is_same_monitor(p, m)).unwrap_or(false))
        .collect();

    if kind == "stage" {
        if let Some(m) = non_primary.get(1).or_else(|| non_primary.first()) {
            return Some(((*m).clone(), false));
        }
    } else if let Some(m) = non_primary.first() {
        return Some(((*m).clone(), false));
    }

    monitors.first().map(|m| (m.clone(), true))
}

#[tauri::command]
pub async fn open_display_window(
    app: AppHandle,
    kind: String,
    monitor_index: Option<usize>,
) -> Result<DisplayStatus, String> {
    let (label, title, url) = match kind.as_str() {
        "projector" => ("projector", "SermonCast — Proyektor", "index.html?window=projector"),
        "stage" => ("stage", "SermonCast — Stage Display", "index.html?window=stage"),
        _ => return Err(format!("Unknown display kind: {kind}")),
    };

    let primary = app.primary_monitor().map_err(|e| e.to_string())?;
    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let target = pick_monitor(&monitors, primary.as_ref(), &kind, monitor_index);
    let go_fullscreen = target
        .as_ref()
        .map(|(_, is_primary)| !*is_primary)
        .unwrap_or(false);

    let win = if let Some(existing) = app.get_webview_window(label) {
        existing
    } else {
        let builder = WebviewWindowBuilder::new(&app, label, WebviewUrl::App(url.into()))
            .title(title)
            .inner_size(960.0, 540.0)
            .decorations(!go_fullscreen)
            .resizable(true);
        let created = builder.build().map_err(|e| e.to_string())?;
        let app_for_event = app.clone();
        created.on_window_event(move |event| {
            if matches!(event, WindowEvent::Destroyed) {
                let status = current_display_status(&app_for_event);
                let _ = app_for_event.emit("display:status", &status);
            }
        });
        created
    };

    if let Some((mon, is_primary)) = target {
        if !is_primary {
            let _ = win.set_fullscreen(false);
            win.set_decorations(false).map_err(|e| e.to_string())?;
            win.set_position(PhysicalPosition::new(mon.position().x, mon.position().y))
                .map_err(|e| e.to_string())?;
            win.set_size(PhysicalSize::new(mon.size().width, mon.size().height))
                .map_err(|e| e.to_string())?;
            win.set_fullscreen(true).map_err(|e| e.to_string())?;
        } else {
            win.set_fullscreen(false).map_err(|e| e.to_string())?;
            win.set_decorations(true).map_err(|e| e.to_string())?;
            let _ = win.center();
        }
    }

    win.show().map_err(|e| e.to_string())?;
    win.set_focus().map_err(|e| e.to_string())?;

    let status = current_display_status(&app);
    app.emit("display:status", &status)
        .map_err(|e| e.to_string())?;
    Ok(status)
}

#[tauri::command]
pub async fn close_display_window(app: AppHandle, kind: String) -> Result<DisplayStatus, String> {
    let label = match kind.as_str() {
        "projector" => "projector",
        "stage" => "stage",
        _ => return Err(format!("Unknown display kind: {kind}")),
    };
    if let Some(win) = app.get_webview_window(label) {
        win.close().map_err(|e| e.to_string())?;
    }
    let status = DisplayStatus {
        projector_open: if label == "projector" {
            false
        } else {
            app.get_webview_window("projector").is_some()
        },
        stage_open: if label == "stage" {
            false
        } else {
            app.get_webview_window("stage").is_some()
        },
    };
    app.emit("display:status", &status)
        .map_err(|e| e.to_string())?;
    Ok(status)
}
