import type Phaser from 'phaser';

/**
 * Keeps a text inside `maxW` x `maxH`: if it is bigger it is scaled down, never clipped. It also works after
 * later setText calls. Use it for every text that sits on a panel, card or button.
 * (Don't use it on a text whose own scale is tweened; tween a container around it instead.)
 */
export function fitText<T extends Phaser.GameObjects.Text>(text: T, maxW: number, maxH = Infinity): T {
  const fit = () => text.setScale(Math.min(1, maxW / text.width, maxH / text.height));
  const update = text.updateText.bind(text);
  text.updateText = () => {
    update();
    fit();
    return text;
  };
  fit();
  return text;
}
