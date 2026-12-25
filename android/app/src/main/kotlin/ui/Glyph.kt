package app.stillwarm.ui

/** Lucide icons (ISC licence), as the paths of their 24 by 24 drawings, with a bar between two paths. The ones that point somewhere turn round in Arabic. */
enum class Glyph(val path: String, val mirrored: Boolean = false) {
    Back("m12 19-7-7 7-7|M19 12H5", mirrored = true),
    Check("M20 6 9 17l-5-5"),
    Minus("M5 12h14"),
    Plus("M5 12h14|M12 5v14"),
    Allow("M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0|m16 9-5.5 5.5L8 12"),
    Hold("M15 3h3a1 1 0 0 1 1 1v16a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-16a1 1 0 0 1 1 -1z|M6 3h3a1 1 0 0 1 1 1v16a1 1 0 0 1 -1 1h-3a1 1 0 0 1 -1 -1v-16a1 1 0 0 1 1 -1z"),
    Block("M18 6 6 18|m6 6 12 12"),
    Warn("m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3|M12 9v4|M12 17h.01"),
    Home("M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8|M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"),
    Archive("M3 3h18a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-18a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1z|M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8|M10 12h4"),
    More("M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0|M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0|M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"),
    Next("m9 18 6-6-6-6", mirrored = true),
    Down("m6 9 6 6 6-6"),
    Offline("M12 20h.01|M8.5 16.429a5 5 0 0 1 7 0|M5 12.859a10 10 0 0 1 5.17-2.69|M19 12.859a10 10 0 0 0-2.007-1.523|M2 8.82a15 15 0 0 1 4.177-2.643|M22 8.82a15 15 0 0 0-11.288-3.764|m2 2 20 20"),
}
