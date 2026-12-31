<h1 align="center">LinacOS</h1>

<p align="center">
  The look and feel of macOS for Ubuntu 26.04, with live Liquid Glass.<br>
  It is one GNOME extension and a style for app windows. Only the login screen needs administrator rights.<br>
  <b>380 KB of code. About 10 MB more memory. No extra load at rest.</b>
</p>

<p align="center">
  <a href="#liquid-glass">Liquid Glass</a> ·
  <a href="#light-on-the-computer">Light on the computer</a> ·
  <a href="#what-you-get">What you get</a> ·
  <a href="#install">Install</a> ·
  <a href="#keys">Keys</a> ·
  <a href="#turn-it-off-or-remove-it">Remove it</a> ·
  <a href="#limits">Limits</a>
</p>

<p align="center">
  <img src="docs/pictures/desk.webp" width="100%" alt="The desktop with a menu bar, a Files window with a frosted side list and three coloured buttons, a calculator and the Dock with icons that grow, on a picture of northern lights.">
</p>

## Liquid Glass

The Dock, menus and panels bend what is really behind them, as it moves. The glass stays clear: you can
still make out what is behind it.

<p align="center">
  <img src="docs/pictures/glass.webp" width="100%" alt="A window slides behind the Dock, whose glass bends it, while the icons grow under the pointer.">
</p>

A slider in Control Center makes the glass clearer still, or almost solid.

<p align="center">
  <img src="docs/pictures/slider.webp" width="75%" alt="The Liquid Glass slider moves between clear and solid, and Control Center and the Dock follow.">
</p>

## Light on the computer

The desktop that Ubuntu already runs draws all of this. There is no browser engine and no program in
the background.

<table align="center">
  <tr>
    <td align="center" valign="top" width="33%"><h3>380 KB</h3>of code, plus the font</td>
    <td align="center" valign="top" width="33%"><h3>10 MB</h3>more memory than plain Ubuntu, 322 instead of 312 MB for the desktop</td>
    <td align="center" valign="top" width="33%"><h3>0 pictures</h3>drawn per second while nothing moves, the same as plain Ubuntu</td>
  </tr>
</table>

<sub>Measured in December 2026 on Ubuntu 26.04 with GNOME 50.1 in a virtual machine, six times each. Plain
Ubuntu was between 306 and 318 MB. LinacOS was at 328 MB after opening every panel.</sub>

## What you get

<table>
  <tr>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/windows-dark.webp">
        <img src="docs/pictures/windows-light.webp" alt="A Files window with yellow, green and red buttons, round toolbar buttons and a floating side list">
      </picture>
      <p><b>App windows</b> with the three coloured buttons at the right, round toolbar buttons, a side
      list of glass from edge to edge and blue folders. Apps made with GTK 3 or GTK 4 get this, which are most of Ubuntu's own.</p>
    </td>
    <td width="50%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/dock-dark.webp">
        <img src="docs/pictures/dock-light.webp" alt="The Dock with icons that grow under the pointer and the name Calculator above one">
      </picture>
      <p><b>Dock.</b> Icons grow under the pointer and hop while an app starts. Click the
      app in front to hide it, and again to bring it back. Rest on an open app to see its windows, live. Drag icons to reorder, or pull one out to
      remove it. The Dock can hide by itself.
      Windows pour into their icon, and Downloads fans out its newest files.</p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/spotlight-dark.webp">
        <img src="docs/pictures/spotlight-light.webp" alt="Spotlight with results for cal: Calculator, a settings page and a web search">
      </picture>
      <p><b>Spotlight</b> finds apps, files, settings and commands. It also calculates and searches the web.</p>
    </td>
    <td valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/apps-dark.webp">
        <img src="docs/pictures/apps-light.webp" alt="Apps, a glass panel with rows of icons under a search field">
      </picture>
      <p><b>Apps</b> shows every app you have in one panel. Scroll through them, or type to search.</p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/control-center-dark.webp">
        <img src="docs/pictures/control-center-light.webp" alt="Control Center made of glass tiles: Wi-Fi, Bluetooth, the song that plays, round buttons and three sliders">
      </picture>
      <p><b>Control Center</b> has Wi-Fi, Bluetooth, Night Light, dark mode, Focus, screenshots, brightness, volume,
      how clear the glass is and what is playing. Click a round sign to switch it, or the rest of its tile for more.</p>
    </td>
    <td valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/notifications-dark.webp">
        <img src="docs/pictures/notifications-light.webp" alt="Notification Center with two notifications above the date and a calendar">
      </picture>
      <p><b>Notification Center</b> lists your notifications above the date and a calendar. New ones drop in
      at the right, on glass.</p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/mission-control-dark.webp">
        <img src="docs/pictures/mission-control-light.webp" alt="Mission Control with two windows side by side and the names of two desktops">
      </picture>
      <p><b>Mission Control</b> spreads out all open windows and lists your desktops. Three fingers up on a
      touchpad open it.</p>
    </td>
    <td valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/pictures/switcher-dark.webp">
        <img src="docs/pictures/switcher-light.webp" alt="The app switcher with the icons of Files and Calculator on glass">
      </picture>
      <p><b>App switcher</b> on Alt+Tab, with one icon for each app.</p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <img src="docs/pictures/lock-screen.webp" alt="The lock screen with a large clock at the top, and a picture, a name and a password field on glass at the bottom">
      <p><b>Lock screen</b> with the large clock. Move the pointer or start typing, and the password field
      appears. Notifications and what is playing lie on glass under the clock.</p>
    </td>
    <td valign="top">
      <img src="docs/pictures/login-screen.webp" alt="The login screen with a large clock and a list of three people">
      <p><b>Login screen</b> with your wallpaper, the same clock and everybody who has an account. This one is
      <a href="#login-screen">a step of its own</a>.</p>
    </td>
  </tr>
</table>

There is also:

- A **menu bar** with the menus of the app in front, battery, Wi-Fi and the clock. Its writing turns black
  on a bright wallpaper. It can hide until the pointer is at the top; the logo menu has the switch.
- **Ubuntu's own menus and questions** on glass, such as the one before you power off.
- **Light and dark**, following Ubuntu, and more than one screen.

<sub>The pictures show a test computer with a made-up network, song, people and notifications.</sub>

## Install

You need Ubuntu 26.04 with its normal desktop, GNOME 50.

```sh
sudo apt install git
git clone https://github.com/ndhuy05/LinacOS.git
cd LinacOS
./install.sh
```

Then log out and in again. The installer changes only your own account and writes down your settings
first. To update, run `git pull` and `./install.sh` again.

### Login screen

The login screen belongs to the whole computer, so it needs your password:

```sh
sudo ./login-screen.sh
```

You see it the next time you start the computer. It uses a copy of your wallpaper and of the scale
of your screens. That scale also counts for other people on this computer who never chose one. Run the command again after you change one of them or update LinacOS.

Ubuntu still checks the password; LinacOS only changes how the screen looks. If that look fails to load,
you get Ubuntu's own login screen.

### Firefox

Firefox draws its own window, so its look is a step of its own too:

```sh
./firefox.sh
```

It downloads the Firefox theme of MacTahoe, 6 MB, and adds it to your Firefox profiles. A profile that already
has a style of its own stays as it is. Close Firefox and open it again to see the theme. Your own changes
belong in `chrome/customChrome.css` in the profile, which updates keep. A new version of Firefox can break parts
of the theme. `./firefox.sh --remove` takes it away again.

### VS Code

VS Code draws its own window buttons. For the coloured ones, set `"window.titleBarStyle": "native"` in its
settings and start it again. Its title then takes a row of its own.

## Keys

| Key | What it does |
|---|---|
| <kbd>Super</kbd> | Spotlight |
| <kbd>Super</kbd>+<kbd>A</kbd> | Apps |
| <kbd>Alt</kbd>+<kbd>Tab</kbd> | Next app |
| <kbd>Alt</kbd>+<kbd>`</kbd> | Next window of the same app |
| <kbd>Super</kbd>+<kbd>S</kbd> | Control Center |
| <kbd>Super</kbd>+<kbd>V</kbd> | Notification Center |

The size of the Dock, magnification and hiding are in the menu under the Ubuntu logo.

## Turn it off or remove it

- **For a while:** choose **Turn Off LinacOS** in the menu under the Ubuntu logo. Ubuntu's bar and dock
  come back at once. The Extensions app turns LinacOS on again.
- **For good:** run `./uninstall.sh`. It puts back every setting that the installer changed.
- **If the desktop does not come up:** press <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F3</kbd>, log in, and run
  `gnome-extensions disable linacos@ndhuy05`.
- **The login screen:** run `sudo ./login-screen.sh --remove`. You can also do that after
  <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>F3</kbd>, from the LinacOS folder.

## Limits

- It was tested in a virtual machine without a real graphics card. How smooth it is on yours, and the
  touchpad gesture, still need a try.
- It works with GNOME 50 only. A new version of GNOME can break any extension, so the installer stops on
  others.
- The menus of an app are the same for every app. They send the usual shortcuts, because apps on Ubuntu do
  not share their own menus.
- Apps from the App Center and apps such as VS Code draw their own windows, so they keep their look. So does
  Firefox without [its own step](#firefox).
- The text size of Ubuntu changes apps but not LinacOS. If everything looks small, choose a larger scale in
  Settings, Displays instead.
- Windows that lie hidden behind an app are still drawn, because the glass needs them. That costs some work
  for the graphics card.
- Turn LinacOS off without uninstalling it, and side lists stay see-through but lose their blur.
- The brightness of a screen on a cable needs the program `ddcutil` (`sudo apt install ddcutil`) and a screen
  that listens to it. Small signs of other programs, such as the keyboard language, are only on the main screen.
- The right-click menu of the desktop icons is a window of Ubuntu's own and has no glass.
- Windows cannot be dragged to another desktop in Mission Control, nor apps from Apps to the Dock.
- The login screen can only copy a wallpaper that is one picture. One that changes with the time of day
  gives a plain colour there.
- The screen that asks for the password of an encrypted disk comes before GNOME and stays as it is.

## Tests

`gjs -m tests/test.js` runs the tests of the calculator, the search, the layouts and the shapes.
`tests/install.sh` and `tests/firefox.sh` test the installers in a made-up home folder.

## Credits

- The part that copies what is behind the glass comes from
  [Glass Shell](https://github.com/mzslav/glass-shell), used under MIT and changed. It is in
  `linacos@ndhuy05/engine`. The glass itself comes from
  [RustyMacOS](https://github.com/ndhuy05/RustyMacOS), the same idea for Windows.
- The look of Firefox is the theme of [MacTahoe](https://github.com/vinceliuice/MacTahoe-gtk-theme) by
  vinceliuice, under MIT. `firefox.sh` downloads it, so it is not in this repository.
- The typeface is [Inter](https://rsms.me/inter/), under the SIL Open Font License.
- The wallpapers in the pictures come with Ubuntu: Big Dipper by mizuno-as and Bluebells Suspended In Time by
  mendhak, both under CC BY-SA 4.0.

LinacOS is under the [MIT license](LICENSE). It is not connected to Apple or Canonical. macOS, Dock, Mission
Control and Spotlight are names of Apple Inc. Ubuntu is a name of Canonical Ltd.
