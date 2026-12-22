import * as T from "three";

// The face of a zombie that has hold of the player, close enough to smell.
export function ghoul() {
  const root = new T.Group(), head = new T.Group(), jaw = new T.Group(), cube = new T.BoxGeometry();
  root.add(head);
  head.add(jaw);
  const flesh = new T.MeshPhongMaterial({ color: 0x94ab72, shininess: 26, specular: 0x3c3c30 });
  const rot = new T.MeshPhongMaterial({ color: 0x5b6446, shininess: 12 });
  const solid = (color: number, shininess = 40) => new T.MeshPhongMaterial({ color, shininess, specular: 0x554652 });
  const gore = solid(0x8c1220, 90), dark = new T.MeshBasicMaterial({ color: 0x0b0407 }), tooth = solid(0xd8c79a), hair = solid(0x241d1c, 8);
  const eye = new T.MeshBasicMaterial({ color: 0xffd143 }), pupil = new T.MeshBasicMaterial({ color: 0x2a0503 }), nail = solid(0x2c2320);
  function part(parent: T.Object3D, material: T.Material, x: number, y: number, z: number, w: number, h: number, d: number, roll = 0) {
    const mesh = new T.Mesh(cube, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.rotation.z = roll;
    parent.add(mesh);
    return mesh;
  }
  // Chest and neck fall away behind the head.
  part(root, solid(0x453a36, 6), 0, -.86, -.62, 1.5, .8, .5);
  part(root, rot, 0, -.45, -.4, .34, .5, .34);
  // The skull faces +Z, toward the player.
  part(head, flesh, 0, .2, -.06, .78, .62, .6);
  part(head, flesh, 0, .4, .2, .74, .17, .14).rotation.x = .25;
  part(head, hair, 0, .53, -.1, .8, .09, .62);
  for (let i = 0; i < 7; i++) part(head, hair, -.36 + i * .12, .42 - .05 * (i * 5 % 4), .335, .035, .2 + .07 * (i * 3 % 4), .02, .1 * (i % 3 - 1));
  part(head, dark, 0, .02, .235, .1, .13, .04);
  const eyes: T.Mesh[] = [];
  for (const s of [-1, 1]) {
    part(head, dark, s * .19, .2, .225, .23, .19, .06, s * .16);
    eyes.push(part(head, eye, s * .19, .2 + s * .01, .255, s > 0 ? .105 : .13, s > 0 ? .1 : .13, .05));
    eyes.push(part(head, pupil, s * .19, .2 + s * .01, .285, .035, .04, .02));
    part(head, flesh, s * .2, .32, .27, .27, .07, .09, s * -.3);
    part(head, rot, s * .3, .02, .2, .15, .2, .13, s * .3);
    // Torn cheeks show the back teeth.
    part(head, gore, s * .31, -.13, .17, .09, .2, .14);
    for (let i = 0; i < 3; i++) part(head, tooth, s * .315, -.12, .1 + i * .055, .1, .06, .03);
  }
  part(head, gore, 0, -.105, .18, .5, .05, .13);
  part(head, dark, 0, -.24, .04, .46, .34, .3);
  const teeth = (parent: T.Object3D, y: number, up: number) => {
    for (let i = 0; i < 7; i++) {
      if ((i + up) % 5 === 3) continue; // Some have gone.
      part(parent, tooth, -.195 + i * .065, y + .012 * (i % 3), .275 + .003 * (i % 2), .05, .09 + .03 * (i * 2 % 3), .04, .12 * (i % 3 - 1));
    }
  };
  teeth(head, -.155, 0);
  jaw.position.set(0, -.13, -.08);
  part(jaw, flesh, 0, -.13, .22, .56, .12, .26);
  part(jaw, rot, 0, -.21, .24, .38, .09, .2);
  part(jaw, gore, 0, -.075, .165, .47, .03, .2);
  part(jaw, gore, .03, -.05, .23, .16, .05, .24).rotation.x = -.2;
  teeth(jaw, -.04, 1);
  const drool = [-.16, .05, .18].map((x) => part(jaw, gore, x, -.24, .345, .018, .2, .015));

  // Hands come round from either side to hold the head still.
  const hands = [-1, 1].map((s) => {
    const hand = new T.Group();
    root.add(hand);
    part(hand, flesh, 0, -.34, -.32, .17, .8, .19).rotation.x = .75;
    part(hand, flesh, 0, 0, 0, .27, .26, .12);
    const fingers = [0, 1, 2, 3].map((i) => {
      const finger = new T.Group();
      finger.position.set(-.1 + i * .067, .12, .02);
      hand.add(finger);
      part(finger, i % 3 ? flesh : rot, 0, .09, .03, .052, .2, .06).rotation.x = .3;
      part(finger, flesh, 0, .2, .11, .045, .07, .16);
      part(finger, nail, 0, .195, .205, .036, .03, .07);
      return finger;
    });
    return { s, hand, fingers };
  });

  return {
    root,
    pose({ at, scale, phase, t, thrown, reduced, impact, near, face, missing }: {
      at: T.Vector3; scale: number; phase: number; t: number; thrown: number; reduced: boolean;
      impact: number; near: number; face: number; missing: number;
    }) {
      flesh.color.setHex(face);
      rot.color.setHex(face).multiplyScalar(.55);
      root.scale.setScalar(scale);
      // It leers for most of each beat, mouth stretching open, then lunges.
      const cycle = (phase / (2 * Math.PI) % 1 + 1) % 1;
      const bite = Math.max(0, Math.cos(phase)) ** 8, gape = cycle > .5 ? ((cycle - .5) * 2) ** .7 * (1 - bite) : 0;
      const calm = reduced ? .25 : 1;
      root.position.copy(at);
      root.position.y += .02 - thrown * .7;
      root.position.z -= thrown * 2.6 + impact * .12;
      root.rotation.set(-thrown * .9, .1 * calm * Math.sin(t * 1.3), .06 * calm * Math.sin(t * 2.1) + thrown * .5);
      // Its head lolls to one side and jerks upright just before each bite.
      const loll = Math.sin(t * .9) > 0 ? 1 : -1;
      const jerk = calm * Math.max(0, Math.sin(t * 5.7)) ** 20;
      head.position.set(.05 * calm * Math.sin(t * 1.7), .03 * Math.sin(t * 2.3), bite * (reduced ? .06 : .34) - .1 * gape);
      head.rotation.set(-.3 * gape + .22 * bite, .16 * calm * bite * Math.sin(t * 38), calm * (loll * .34 * (1 - bite) * (1 - gape * .6) + .3 * jerk));
      jaw.rotation.x = .1 + .95 * gape + .12 * Math.sin(t * 9) * (1 - bite);
      eyes.forEach((e, i) => { e.position.y = .2 + (i > 1 ? .01 : -.01) + (i % 2 ? .02 * calm * Math.sin(t * 6 + i) : 0); });
      drool.forEach((d, i) => { d.scale.y = .13 + .13 * (.5 + .5 * Math.sin(t * 1.9 + i * 2)); d.position.y = -.17 - d.scale.y / 2; });
      for (const { s, hand, fingers } of hands) {
        // Seen from the front, its right arm is on the left.
        hand.visible = !(missing & (s > 0 ? 4 : 8));
        const slip = impact * .16 + thrown * .8;
        hand.position.set(s * (.62 + .5 * (1 - near) + slip), -.3 + .05 * Math.sin(t * 2.6 + s) - thrown * .5, .34 + .05 * bite);
        hand.rotation.set(.15, -s * .75, -s * (.42 + .06 * Math.sin(t * 3.1 + s)));
        fingers.forEach((f, i) => { f.rotation.x = .25 + .3 * near + .22 * calm * Math.sin(t * 7 + i * 1.1 + s); });
      }
    },
  };
}
