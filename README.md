<a name="readme-top"></a>

# Backgammon

Play it here: <https://bell-kevin.github.io/backgammon/>

A complete game of backgammon that runs in the browser, on a phone, a tablet or a desktop. It plays by the full standard rules, including the doubling cube and match play with the Crawford rule, and it has a computer opponent with four strengths. No account, no ads and no tracking.

![Mid-game on a desktop, classic board](screenshots/desktop.png)

<p>
  <img src="screenshots/phone-dark.png" alt="The green felt board on a phone in dark mode" width="260">
  <img src="screenshots/tablet-midnight.png" alt="The midnight board on a tablet" width="520">
</p>

## Features

- **The full rules:** opening roll, doubles played four times, using both dice (or the larger one when only one can be played), hitting, entering from the bar, bearing off with the higher-point rule, gammons and backgammons.
- **The doubling cube:** doubles, takes, passes and redoubles, with cube ownership.
- **Match play:** matches to 1, 3, 5, 7, 9, 11 or 15 points, with the Crawford rule. Or money play with the optional Jacoby rule, beavers and automatic doubles.
- **A computer opponent:** Easy, Medium, Hard and Expert. It also makes its own cube decisions: when to double, take, pass or beaver.
- **Two players** on one device.
- **Made for every screen:** tap a checker and then its destination, drag it, or double-tap to move it by the higher die. The layout changes for phones held upright or sideways, tablets and desktops.
- **Help while you play:** legal moves highlighted, undo within the turn, a hint that shows the computer's choice, arrows for your opponent's last move, pip counts, and a game record.
- **Three boards** (Classic, Green felt, Midnight), light and dark modes, light or dark checkers, and your home board on the right or the left.
- **Keyboard support:** <kbd>R</kbd> roll, <kbd>Enter</kbd> done, <kbd>U</kbd> undo, <kbd>D</kbd> double, <kbd>H</kbd> hint, and Tab to reach the points you can move.
- Your game is saved in the browser, so a reload carries on where you were.

## How to play

Tap **Roll to start**. Each player rolls one die and the higher one moves first. On your turn, tap one of your checkers (the ones you can move are outlined), then tap one of the highlighted points. When the dice are used up, tap **Done** or the dice. Before you roll you can tap **Double** to offer the cube.

The in-game **Rules** screen explains every rule. They follow the standard rules of backgammon as given by [Backgammon Galore](https://bkgm.com/rules.html) and the [GNU Backgammon manual](https://gnubg.readthedocs.io/en/latest/rules.html).

## How the computer plays

The computer scores every legal play with a hand-tuned evaluator. In races it estimates winning chances from the pip counts. In contact positions it weighs the pip count, made points (especially in the home board), primes and the checkers trapped behind them, anchors, checkers on the bar, and the chance of each blot being hit, worked out over all 36 rolls.

- **Easy** and **Medium** add random noise to that score, a lot or a little.
- **Hard** takes its 4 best candidates and looks one roll ahead: for each, it tries all 21 different rolls the opponent could throw and assumes the best reply.
- **Expert** looks ahead the same way on its 14 best candidates.

The cube decisions use the same evaluator: the computer doubles at about 68% to win (and holds the cube when it is far enough ahead to play for a gammon), takes at 22% or better in money play, and follows match rules such as not doubling when a win already wins the match, and doubling straight away after the Crawford game when it is the trailer.

The computer thinks in a Web Worker, so the board stays smooth while it does.

## Running it yourself

You need Node.js 22.18 or newer (the tests run TypeScript directly).

```bash
npm ci          # install exactly what package-lock.json lists
npm run dev     # start a local server with live reload
npm test        # run the rules, match and AI tests
npm run lint    # check the code
npm run build   # type check, then build the site into dist/
```

The code is laid out like this:

- `src/engine/`: the rules. `moves.ts` generates legal moves, `game.ts` is the game and match state machine (opening roll, turns, cube, scoring, Crawford rule). Both are pure TypeScript with no browser code.
- `src/ai/`: the evaluator, the computer player and its cube decisions, and the Web Worker that runs them.
- `src/components/`: the SVG board, dialogs and rules screen.
- `tests/`: tests for the rules engine, the match state machine and the computer player.

Every pull request runs the lint, the tests and the build. Every push to `main` runs the tests and the build, then deploys the site to GitHub Pages.

## License

Backgammon is free software under the [GNU Affero General Public License v3.0](LICENSE).

--------------------------------------------------------------------------------------------------------------------------
== We're Using GitHub Under Protest ==

This project is currently hosted on GitHub.  This is not ideal; GitHub is a
proprietary, trade-secret system that is not Free and Open Source Software
(FOSS).  We are deeply concerned about using a proprietary system like GitHub
to develop our FOSS project. I have a [website](https://bell-kevin.github.io/) where the
project contributors are actively discussing how we can move away from GitHub
in the long term.  We urge you to read about the [Give up GitHub](https://GiveUpGitHub.org) campaign 
from [the Software Freedom Conservancy](https://sfconservancy.org) to understand some of the reasons why GitHub is not 
a good place to host FOSS projects.

If you are a contributor who personally has already quit using GitHub, please
email me at **bellKevin@pm.me** for how to send us contributions without
using GitHub directly.

Any use of this project's code by GitHub Copilot, past or present, is done
without our permission.  We do not consent to GitHub's use of this project's
code in Copilot.

![Logo of the GiveUpGitHub campaign](https://sfconservancy.org/img/GiveUpGitHub.png)

<p align="right">(<a href="#readme-top">back to top</a>)</p>
