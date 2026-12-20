import { Dialog } from './Dialog.tsx';

interface Props {
  open: boolean;
  onClose: () => void;
}

export function RulesDialog({ open, onClose }: Props) {
  return (
    <Dialog open={open} title="How to play" onClose={onClose} wide footer={<button type="button" className="btn btn-primary" onClick={onClose}>Got it</button>}>
      <div className="rules">
        <section>
          <h3>Playing on this board</h3>
          <ul>
            <li><strong>Move a checker:</strong> tap it, then tap a highlighted point. Or drag it there.</li>
            <li><strong>Double-tap</strong> a checker to move it by the higher die it can use.</li>
            <li>A move that needs both dice lands in one go when the point between is open. To hit a blot on the way, move one die at a time.</li>
            <li><strong>Undo</strong> takes back moves until you finish the turn. Tap <strong>Done</strong> or the dice to finish it.</li>
            <li><strong>Hint</strong> shows the play the computer would make for you.</li>
            <li>Keys: <kbd>R</kbd> or <kbd>Space</kbd> roll, <kbd>Enter</kbd> done, <kbd>U</kbd> undo, <kbd>D</kbd> double, <kbd>H</kbd> hint, <kbd>Esc</kbd> cancel. Tab moves between the points you can use.</li>
          </ul>
        </section>

        <section>
          <h3>The goal</h3>
          <p>Each player has 15 checkers. Move all of them around the board into your home board, then bear them off. The first player to bear off all 15 wins.</p>
          <p>You move toward your home board in the corner nearest you. Your opponent moves the opposite way. The point numbers on the board count down from 24 to 1 in the direction the player on roll moves.</p>
        </section>

        <section>
          <h3>Setup and the opening roll</h3>
          <p>Each player starts with two checkers on their 24-point, five on the 13-point, three on the 8-point and five on the 6-point.</p>
          <p>To start, each player rolls one die. The higher die moves first and plays both numbers. A tie is rolled again.</p>
        </section>

        <section>
          <h3>Moving</h3>
          <ul>
            <li>Each die is a separate move. One checker can use both dice if it can stop on the point between.</li>
            <li>A doubles roll is played four times.</li>
            <li>A checker may land on any point except one held by two or more of the opponent's checkers.</li>
            <li>You must use both dice if you can. If you can use only one, you must use the larger when either could be played. With doubles, play as many as you can. If you can't move at all, you lose the turn.</li>
          </ul>
        </section>

        <section>
          <h3>Hitting and the bar</h3>
          <p>A single checker on a point is a <em>blot</em>. Landing on an opponent's blot hits it and puts it on the bar.</p>
          <p>A checker on the bar must come back in before any other checker moves. It enters on the opponent's home board, on the point matching a die. If both entry points are blocked, the turn is lost.</p>
        </section>

        <section>
          <h3>Bearing off</h3>
          <ul>
            <li>You may bear off only when all 15 of your checkers are in your home board.</li>
            <li>A die removes a checker from the matching point. If that point is empty, you must move a checker from a higher point instead. If there is no checker higher, a checker comes off from the highest point you have.</li>
            <li>You don't have to bear off if another legal move uses the die.</li>
            <li>If a checker is hit while you bear off, it must come back around to your home board before you bear off again.</li>
          </ul>
        </section>

        <section>
          <h3>Winning: single, gammon, backgammon</h3>
          <ul>
            <li><strong>Single game:</strong> the loser has borne off at least one checker. Worth the cube's value.</li>
            <li><strong>Gammon:</strong> the loser has borne off none. Worth twice the cube.</li>
            <li><strong>Backgammon:</strong> the loser has borne off none and still has a checker on the bar or in the winner's home board. Worth three times the cube.</li>
          </ul>
        </section>

        <section>
          <h3>The doubling cube</h3>
          <p>A game starts at one point, with the cube in the middle. At the start of your turn, before you roll, you may double the stakes. Your opponent then either takes, playing on for twice as much and owning the cube, or passes and loses the game at the stake before the double.</p>
          <p>Only the player who owns the cube may double again (a redouble). The cube goes up to 64.</p>
        </section>

        <section>
          <h3>Match play and the Crawford rule</h3>
          <p>A match is played to a set number of points. Gammons and backgammons count in full.</p>
          <p><strong>Crawford rule:</strong> the first time a player gets within one point of winning, nobody may double in the next game (the Crawford game). In the games after it, doubling is allowed again.</p>
          <p>In a one-point match the cube is not used.</p>
        </section>

        <section>
          <h3>Money play options</h3>
          <ul>
            <li><strong>Jacoby rule:</strong> gammons and backgammons count as a single game unless someone doubled during the game.</li>
            <li><strong>Beavers:</strong> when doubled, you may redouble at once and keep the cube. The original doubler then takes or passes.</li>
            <li><strong>Automatic doubles:</strong> a tied opening roll doubles the stakes (the cube stays in the middle). Limited to one per game.</li>
          </ul>
        </section>

        <p className="rules-source">
          Rules follow the standard rules of backgammon as given by <a href="https://bkgm.com/rules.html" target="_blank" rel="noreferrer">Backgammon Galore</a> and the <a href="https://gnubg.readthedocs.io/en/latest/rules.html" target="_blank" rel="noreferrer">GNU Backgammon manual</a>.
        </p>
      </div>
    </Dialog>
  );
}
