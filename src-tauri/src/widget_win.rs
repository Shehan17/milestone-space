//! Keeps the Today widget on screen through "Show desktop" (Win+D, or the far end of the taskbar).
//! Windows minimizes every window then, the widget too, and brings the desktop to the front. Two
//! system event hooks undo that, the way desktop widget apps (Rainmeter) do: a minimized widget comes
//! straight back without taking the focus, and while the desktop is in front the widget is raised
//! above it. When another app comes to the front, the widget goes back to its own layer.
//! Show desktop sends a burst of these events in no fixed order (it depends on which window was in
//! front, e.g. the widget after it was moved), so when they stop the widget is checked once more
//! against whatever is in front by then.
//! The hooks only get events (no polling), on the main thread's message loop.
//! While the quick capture box is open the widget is raised too, just under the box, and goes back to
//! its layer when the box hides (`set_quick_open`, from lib.rs).

use crate::{settings::SettingsState, QUICK, WIDGET};
use std::{
    sync::{
        atomic::{AtomicBool, AtomicIsize, AtomicU32, Ordering},
        OnceLock,
    },
    thread,
    time::Duration,
};
use tauri::{AppHandle, Manager, WebviewWindow};
use windows::Win32::{
    Foundation::HWND,
    System::Threading::GetCurrentProcessId,
    UI::{
        Accessibility::{SetWinEventHook, HWINEVENTHOOK},
        WindowsAndMessaging::{
            GetClassNameW, GetForegroundWindow, IsIconic, IsWindowVisible, SetWindowPos, ShowWindow, ShowWindowAsync,
            EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_MINIMIZESTART, HWND_TOPMOST, OBJID_WINDOW, SWP_NOACTIVATE, SWP_NOMOVE,
            SWP_NOSIZE, SW_SHOWNOACTIVATE, WINEVENT_OUTOFCONTEXT,
        },
    },
};

static APP: OnceLock<AppHandle> = OnceLock::new();
/// The widget's window handle, 0 until it's first built (it's never destroyed after that, only hidden).
static WIDGET_HWND: AtomicIsize = AtomicIsize::new(0);
/// The desktop is in front, so the widget is raised above it.
static RAISED: AtomicBool = AtomicBool::new(false);
/// The quick capture box is open, so the widget is raised just under it.
static QUICK_OPEN: AtomicBool = AtomicBool::new(false);
/// Counts the events, so only the last one of a burst leads to the settled check.
static EVENTS: AtomicU32 = AtomicU32::new(0);
/// How long after the last event the widget is checked again. Show desktop's events come well within it.
const SETTLE: Duration = Duration::from_millis(250);

/// Starts listening. Call once from setup (the main thread, whose message loop delivers the events).
pub fn install(app: &AppHandle) {
    let _ = APP.set(app.clone());
    unsafe {
        // Any app coming to the front, and minimizes in this app only.
        SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, None, Some(on_event), 0, 0, WINEVENT_OUTOFCONTEXT);
        let pid = GetCurrentProcessId();
        SetWinEventHook(EVENT_SYSTEM_MINIMIZESTART, EVENT_SYSTEM_MINIMIZESTART, None, Some(on_event), pid, 0, WINEVENT_OUTOFCONTEXT);
    }
}

/// Remembers the widget's window once it's built.
pub fn track(window: &WebviewWindow) {
    if let Ok(hwnd) = window.hwnd() {
        WIDGET_HWND.store(hwnd.0 as isize, Ordering::Relaxed);
    }
}

/// Raises the widget under the quick capture box while it's open, or puts it back on its layer.
pub fn set_quick_open(app: &AppHandle, open: bool) {
    if QUICK_OPEN.swap(open, Ordering::Relaxed) != open {
        let _ = app.run_on_main_thread({
            let app = app.clone();
            move || refresh(&app)
        });
    }
}

/// The widget's window while it's on. A minimized window still counts as visible.
fn shown_widget() -> Option<HWND> {
    let widget = HWND(WIDGET_HWND.load(Ordering::Relaxed) as _);
    (!widget.is_invalid() && unsafe { IsWindowVisible(widget) }.as_bool()).then_some(widget)
}

fn class_name(hwnd: HWND) -> String {
    let mut buf = [0u16; 64];
    let len = unsafe { GetClassNameW(hwnd, &mut buf) };
    String::from_utf16_lossy(&buf[..len.max(0) as usize])
}

/// Whether the widget belongs above `front`: yes for the desktop (WorkerW or Progman), no for other
/// apps. None for the taskbar, the widget itself (clicked while the desktop is shown) and no window,
/// which leave it where it is.
fn raise_for(front: HWND, widget: HWND) -> Option<bool> {
    if front.is_invalid() || front == widget {
        return None;
    }
    match class_name(front).as_str() {
        "WorkerW" | "Progman" => Some(true),
        "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" => None,
        _ => Some(false),
    }
}

unsafe extern "system" fn on_event(_: HWINEVENTHOOK, event: u32, hwnd: HWND, id_object: i32, _: i32, _: u32, _: u32) {
    // Nothing to do while the widget is off (hidden).
    let Some(widget) = shown_widget() else { return };
    if id_object != OBJID_WINDOW.0 {
        return;
    }
    check_when_settled();
    if event == EVENT_SYSTEM_MINIMIZESTART {
        if hwnd == widget {
            unsafe {
                let _ = ShowWindowAsync(widget, SW_SHOWNOACTIVATE);
            }
        }
        return;
    }
    let Some(raise) = raise_for(hwnd, widget) else { return };
    if RAISED.swap(raise, Ordering::Relaxed) != raise {
        on_main_thread(refresh);
    }
}

/// Runs `f` on the main thread, queued on the event loop rather than inside the event callback. It
/// applies whatever RAISED is by then, so quick changes can't end in the wrong layer.
fn on_main_thread(f: fn(&AppHandle)) {
    if let Some(app) = APP.get() {
        let handle = app.clone();
        let _ = app.run_on_main_thread(move || f(&handle));
    }
}

/// Runs `check` once no event has come for SETTLE.
fn check_when_settled() {
    let event = EVENTS.fetch_add(1, Ordering::Relaxed).wrapping_add(1);
    thread::spawn(move || {
        thread::sleep(SETTLE);
        if EVENTS.load(Ordering::Relaxed) == event {
            on_main_thread(check);
        }
    });
}

/// Decides the layer again from what is in front now, however the burst of events went.
fn check(app: &AppHandle) {
    let Some(widget) = shown_widget() else { return };
    if let Some(raise) = raise_for(unsafe { GetForegroundWindow() }, widget) {
        RAISED.store(raise, Ordering::Relaxed);
    }
    refresh(app);
}

/// Brings a minimized widget back without taking the focus, then puts it on its layer. The restore
/// comes first: Tauri rewrites the window style when the layer changes, and doing that to a minimized
/// window can leave it impossible to restore.
fn refresh(app: &AppHandle) {
    let (Some(widget), Some(window)) = (shown_widget(), app.get_webview_window(WIDGET)) else { return };
    unsafe {
        if IsIconic(widget).as_bool() {
            let _ = ShowWindow(widget, SW_SHOWNOACTIVATE);
        }
    }
    // Changing the layer goes through Tauri: its window code keeps an "always on bottom" window at
    // the bottom.
    let quick = QUICK_OPEN
        .load(Ordering::Relaxed)
        .then(|| app.get_webview_window(QUICK).and_then(|quick| quick.hwnd().ok()))
        .flatten();
    if quick.is_some() || RAISED.load(Ordering::Relaxed) {
        let _ = window.set_always_on_bottom(false);
        let _ = window.set_always_on_top(true);
        // Tauri does nothing when the widget is already on top, but the desktop may have come up over it since.
        // With quick capture open it goes just under the box, so it never covers it.
        let after = quick.unwrap_or(HWND_TOPMOST);
        unsafe {
            let _ = SetWindowPos(widget, Some(after), 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }
    } else if !app.state::<SettingsState>().get().widget_on_top {
        let _ = window.set_always_on_top(false);
        let _ = window.set_always_on_bottom(true);
    }
}
