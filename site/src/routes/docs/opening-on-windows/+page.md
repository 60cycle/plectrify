---
title: Running it on Windows
description: Windows may warn about the Plectrify installer, or Smart App Control may block the app outright. Nothing is wrong with it; the build is not code-signed. Here is what that means and how to get past it.
---

## What you will see

The Windows build is not code-signed yet, and Windows treats unsigned software in one of
two ways, depending on how your PC is set up:

- **"Windows protected your PC"** (Microsoft Defender SmartScreen). A blue box when you open
  the downloaded installer. This is a warning, and it can be passed in two clicks.
- **"Smart App Control blocked an app that may be unsafe"**. A dark box naming
  `C:\Program Files\Plectrify\Plectrify.exe`, with only **Okay** and **Get apps from the
  Store**. This is a block, and it has no button to run the app anyway.

Neither means anything is wrong with the file. Both say the same thing: Windows cannot find
a publisher signature on it, and Microsoft has not yet seen enough copies to build a
reputation for it.

## Why

To vouch for an app, Windows wants it signed with a code-signing certificate from an
authority Microsoft trusts. That costs money every year, and Plectrify is written by one
person and given away under the AGPL, so the Windows build is not signed yet.

You can decide for yourself whether to trust it. Two things help more than our say-so: the
[complete source](https://github.com/60cycle/plectrify) is published for every release, and
every download comes with a SHA-256 checksum you can verify (below).

## "Windows protected your PC"

1. Click **More info**.
2. Click **Run anyway**.
3. The installer opens; click through it. Windows will not ask again for this file.

Or remove the "downloaded from the internet" mark before opening it. In PowerShell:

```powershell
Unblock-File "$HOME\Downloads\Plectrify-win-x64-setup.exe"
```

There is no output, and that means it worked. It changes nothing inside the installer.

## "Smart App Control blocked an app"

Smart App Control checks every program each time it starts, not just downloads, and it has
no per-app exception. `Unblock-File` does not help here, and neither does reinstalling.
As long as it is on, it will block Plectrify. The only way past it is to turn it off:

1. Open **Settings → Privacy & security → Windows Security → App & browser control**.
2. Under **Smart App Control**, click **Smart App Control settings**.
3. Choose **Off**.

Plectrify then opens normally.

Before you decide, know that **on older Windows 11 builds, turning Smart App Control off is
permanent** until Windows is reset or reinstalled. Newer builds let you switch it back on in
the same place. If your settings page warns that it cannot be turned back on, believe it.
Everything else in Windows Security (Microsoft Defender antivirus, SmartScreen, the firewall)
stays on either way.

The same switch can be set with one line of PowerShell. This sets the registry value behind
the settings page rather than calling a documented command, so prefer the settings page if
you can. Paste it into an ordinary PowerShell window; Windows asks for administrator
permission once:

```powershell
Start-Process powershell -Verb RunAs -ArgumentList '-NoProfile -Command "Set-ItemProperty -Path HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy -Name VerifiedAndReputablePolicyState -Value 0; CiTool.exe --refresh"'
```

If `CiTool.exe` is not found on your Windows version, restart the PC instead.

**Plugins are checked too.** Smart App Control also blocks unsigned plugin files (`.vst3`,
`.dll`), and many free amp sims and effects are unsigned. On a PC where it stays on, those
plugins would be refused even once Plectrify itself is signed.

## Verifying your download first

If you would rather check the file before running it, every release publishes a checksum
beside the installer. Download `Plectrify-win-x64-setup.exe.sha256` from the
[releases page](https://github.com/60cycle/plectrify/releases), then run in PowerShell:

```powershell
(Get-FileHash "$HOME\Downloads\Plectrify-win-x64-setup.exe" -Algorithm SHA256).Hash
```

Compare the hex string it prints with the one in the `.sha256` file, ignoring upper and
lower case. If they match, the file you have is byte-for-byte the file that was published.

## Afterwards

**Updates skip the SmartScreen warning** (from version 0.1.9). When the notice in the corner
offers **Install update**, Plectrify downloads the new version itself and checks it against
the release's checksum. A file the app downloads was never marked by a browser, so
SmartScreen has nothing to warn about. Windows still asks for permission to install, and that
prompt reads "Unknown publisher" for the same reason as above. Smart App Control, if it is
on, blocks every version alike.

## When this goes away

Once the Windows build is code-signed, Smart App Control and SmartScreen will recognise the
publisher, and this page will no longer apply.
