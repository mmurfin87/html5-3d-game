import * as T from "three";

// The eagle that has hold of the player, beak first.
export function raptor() {
  const root = new T.Group(), head = new T.Group(), jaw = new T.Group(), cube = new T.BoxGeometry();
  root.add(head);
  head.add(jaw);
  const solid = (color: number, shininess = 30) => new T.MeshPhongMaterial({ color, shininess, specular: 0x554652 });
  const bone = solid(0xe4d5ac), dark = solid(0x282431), rust = solid(0x774037), horn = solid(0xe29b27, 70), tip = solid(0x382328, 80),
    leather = solid(0xbd7627), claw = solid(0x16121a, 90), red = new T.MeshBasicMaterial({ color: 0xd22a1c }),
    gold = new T.MeshBasicMaterial({ color: 0xffbb22 }), black = new T.MeshBasicMaterial({ color: 0x140506 });
  function part(parent: T.Object3D, material: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, pitch = 0, roll = 0) {
    const mesh = new T.Mesh(cube, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.rotation.set(pitch, 0, roll);
    parent.add(mesh);
    return mesh;
  }
  // Breast and shoulders behind the head, which faces +Z, toward the player.
  part(root, dark, 0, -.12, -.75, 1.15, 1, .6);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) part(root, i % 2 ? dark : rust, s * (.14 + .1 * (i % 2)), .1 - i * .16, -.42, .24, .2, .06, .2);
  part(head, bone, 0, .08, -.1, .5, .46, .52);
  for (let i = 0; i < 5; i++) part(head, rust, 0, .36 - .03 * i, .06 - i * .12, .09, .32, .12, -.6);
  part(head, horn, 0, .04, .25, .27, .19, .28, .18);
  part(head, tip, 0, -.07, .4, .15, .24, .1, .3);
  part(jaw, horn, 0, -.02, .16, .2, .06, .26);
  part(jaw, black, 0, .02, .1, .16, .03, .2);
  jaw.position.set(0, -.1, .08);
  for (const s of [-1, 1]) {
    part(head, red, s * .2, .14, .14, .13, .12, .09);
    part(head, gold, s * .205, .14, .18, .07, .07, .04);
    part(head, black, s * .205, .14, .2, .026, .05, .02);
    part(head, dark, s * .2, .225, .17, .2, .05, .13, 0, s * .4);
  }
  const wings = [-1, 1].map((s) => {
    const wing = new T.Group();
    wing.position.set(s * .5, .25, -.75);
    root.add(wing);
    part(wing, rust, s * .55, 0, 0, 1.2, .2, .16);
    for (let i = 0; i < 6; i++) part(wing, i % 2 ? dark : rust, s * (.25 + i * .2), -.36 - .03 * i, -.03 * (i % 2), .19, .7, .05, 0, s * .1 * i);
    return { s, wing };
  });
  // Talons come in from both sides to close on the shoulders.
  const feet = [-1, 1].map((s) => {
    const foot = new T.Group();
    root.add(foot);
    part(foot, leather, 0, .2, -.3, .13, .62, .14, .7);
    part(foot, leather, 0, 0, 0, .2, .15, .2);
    const toes = [-1, 0, 1].map((j) => {
      const toe = new T.Group();
      toe.position.set(j * .1, -.02, .08);
      foot.add(toe);
      part(toe, leather, 0, 0, .1, .07, .08, .25);
      part(toe, claw, 0, -.07, .24, .055, .19, .06, -.45);
      return toe;
    });
    return { s, foot, toes };
  });
  return {
    root,
    pose({ at, scale, bite, t, thrown, reduced, impact, near }: {
      at: T.Vector3; scale: number; bite: number; t: number; thrown: number; reduced: boolean; impact: number; near: number;
    }) {
      const calm = reduced ? .25 : 1;
      root.scale.setScalar(scale);
      root.position.copy(at);
      root.position.y += .16 + .03 * calm * Math.sin(t * 9) + thrown * 1.8;
      root.position.z -= thrown * 2.4 + impact * .12;
      root.rotation.set(.12 - thrown * .5, .06 * calm * Math.sin(t * 1.7), .05 * calm * Math.sin(t * 2.3) + thrown * .4);
      // Cock the head, then peck.
      head.position.set(0, -.05 * bite, bite * (reduced ? .05 : .26));
      head.rotation.set(.3 * bite, .2 * calm * Math.sin(t * 2.9) * (1 - bite), .28 * calm * Math.sin(t * 1.4) * (1 - bite));
      jaw.rotation.x = .12 + .4 * (1 - bite) * Math.max(0, Math.sin(t * 5));
      for (const { s, wing } of wings) wing.rotation.set(0, -s * .25, s * (.2 + (reduced ? .1 : .5) * Math.sin(t * 9)));
      for (const { s, foot, toes } of feet) {
        foot.position.set(s * (.5 + .45 * (1 - near) + impact * .14 + thrown * .6), -.42 + .02 * Math.sin(t * 6 + s), .3);
        foot.rotation.set(.1, -s * .5, s * .2);
        toes.forEach((toe, i) => { toe.rotation.x = .5 * near + .1 * calm * Math.sin(t * 7 + i + s) - .5 * impact; });
      }
    },
  };
}
