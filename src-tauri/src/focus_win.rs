//! Gives the quick capture box the keyboard when it's shown. Windows only lets the app in front hand
//! over the focus, so `set_focus` alone sometimes leaves the box on top while typing still goes to
//! the app you were in. Attaching to that app's input thread for a moment is allowed, the way
//! launchers do it. It can't take the keyboard from an app running as administrator.

use windows::Win32::{
    Foundation::HWND,
    System::Threading::{AttachThreadInput, GetCurrentThreadId},
    UI::{
        Input::KeyboardAndMouse::SetFocus,
        WindowsAndMessaging::{BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, SetForegroundWindow},
    },
};

/// Brings `hwnd` to the front with the keyboard. Call on the thread that owns the window (the main one).
/// Its WM_SETFOCUS makes wry move the focus into WebView2.
pub fn bring_to_front(hwnd: HWND) {
    unsafe {
        let ours = GetCurrentThreadId();
        let foreground = GetForegroundWindow();
        let theirs = if foreground.is_invalid() || foreground == hwnd { 0 } else { GetWindowThreadProcessId(foreground, None) };
        let attached = theirs != 0 && theirs != ours && AttachThreadInput(ours, theirs, true).as_bool();
        let _ = BringWindowToTop(hwnd);
        let _ = SetForegroundWindow(hwnd);
        let _ = SetFocus(Some(hwnd));
        if attached {
            let _ = AttachThreadInput(ours, theirs, false);
        }
    }
}
