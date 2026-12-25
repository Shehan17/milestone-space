//! The edge of the small frameless windows (quick capture, the Today widget). Windows 11 rounds their
//! corners and draws a thin line around them; giving that line the theme's color makes it the window's
//! only border. A border drawn by the page is square, so the rounding cut it off at the corners.

use std::ffi::c_void;
use windows::Win32::{
    Foundation::HWND,
    Graphics::Dwm::{
        DWMWA_BORDER_COLOR, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND, DWMWINDOWATTRIBUTE, DwmSetWindowAttribute,
    },
};

/// Rounds `hwnd` and colors its edge. False on Windows 10, which can't do either.
pub fn set_edge(hwnd: HWND, (r, g, b): (u8, u8, u8)) -> bool {
    let set = |attribute: DWMWINDOWATTRIBUTE, value: u32| {
        // Both attributes take a 32-bit value.
        unsafe { DwmSetWindowAttribute(hwnd, attribute, (&raw const value).cast::<c_void>(), size_of::<u32>() as u32) }.is_ok()
    };
    // A COLORREF is 0x00BBGGRR.
    let color = u32::from_le_bytes([r, g, b, 0]);
    set(DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND.0 as u32) && set(DWMWA_BORDER_COLOR, color)
}
