import './styles/tokens.css';
import './styles/main.css';

import { GameEngine } from './engine/GameEngine';
import { HudController } from './ui/HudController';

function bootstrap(): void {
  const mount = document.getElementById('canvas-mount');
  if (!mount) {
    throw new Error('Could not locate #canvas-mount element');
  }

  const hud = new HudController();
  const engine = new GameEngine(mount, {
    onHudUpdate: (snapshot) => hud.update(snapshot),
    onZoneBanner: (name, kicker) => hud.showZoneBanner(name, kicker),
    onFloatingCallout: (x, y, text, variant) =>
      hud.showFloatingCallout(x, y, text, variant),
    onSaveChanged: (save) => hud.syncSave(save),
  });

  hud.bind(engine);
  hud.syncSave(engine.save);
}

bootstrap();
