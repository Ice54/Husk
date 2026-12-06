# Contributing

## Language constraints

The project compiles with the csc.exe that ships with Windows, which means **C# 5**:

- No string interpolation (`$""`), `?.`, `nameof`, `out var`, or expression-bodied members. Lambdas are fine.
- Qualify `System.Windows.Forms.Timer`.
- Threads: `new Thread(new ThreadStart(delegate() { ... }))`, and marshal back to the UI with `UI(Action)`.
- Avoid CS0136 (reusing a variable name in a nested scope).
- Files are UTF-8 (`/codepage:65001`).

## Building

Run `build.bat`. CI runs the same script, so a green build there means it compiles.

## Pull requests

Keep changes focused, and describe how you tested them (which launchers/emulators, which drive type).
