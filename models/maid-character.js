// Procedural 3D character based on the supplied front / side / back reference.
export function createMaidCharacter(THREE, bot, state) {
  const makeMat = (color, roughness = 0.72, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide });

  const skin = makeMat(0xffdcd8, 0.86);
  const skinShade = makeMat(0xf2bfc2, 0.9);
  const hair = makeMat(0x344a91, 0.32);
  const hairLight = makeMat(0x526fba, 0.34);
  const hairDeep = makeMat(0x202d61, 0.4);
  const hairHighlight = makeMat(0x83a8e5, 0.42);
  const navy = makeMat(0x20294f, 0.62);
  const navyLight = makeMat(0x354575, 0.56);
  const white = makeMat(0xf7f5fa, 0.78);
  const lace = makeMat(0xffffff, 0.82);
  const shoeMat = makeMat(0x202849, 0.58);
  const soleMat = makeMat(0x151b36, 0.78);
  const eyeWhite = makeMat(0xffffff, 0.35);
  const irisMat = makeMat(0x4778c8, 0.28);
  const irisLight = makeMat(0x80b8ed, 0.25);
  const pupilMat = makeMat(0x17254b, 0.22);
  const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const gold = makeMat(0xd9c7a0, 0.35, 0.48);

  function add(parent, geometry, material, position, scale, rotation) {
    const mesh = new THREE.Mesh(geometry, material);
    if (position) mesh.position.set(position[0], position[1], position[2]);
    if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
    if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    parent.add(mesh);
    return mesh;
  }

  function ellipsoid(parent, position, scale, material, rotation) {
    return add(parent, new THREE.SphereGeometry(1, 36, 28), material, position, scale, rotation);
  }

  function tube(parent, points, radius, material, segments = 36, radialSegments = 8) {
    const curve = new THREE.CatmullRomCurve3(
      points.map(point => new THREE.Vector3(point[0], point[1], point[2])),
      false,
      "centripetal"
    );
    return add(parent, new THREE.TubeGeometry(curve, segments, radius, radialSegments, false), material);
  }

  function taperedLock(parent, points, radius, material) {
    const curve = new THREE.CatmullRomCurve3(
      points.map(point => new THREE.Vector3(point[0], point[1], point[2])),
      false,
      "centripetal"
    );
    const segments = 42;
    const sides = 12;
    const frames = curve.computeFrenetFrames(segments, false);
    const vertices = [];
    const indices = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const center = curve.getPointAt(t);
      const taper = 0.075 + 0.925 * Math.pow(1 - t, 0.78);
      const r = radius * taper;
      for (let j = 0; j <= sides; j++) {
        const angle = (j / sides) * Math.PI * 2;
        const normal = frames.normals[i];
        const binormal = frames.binormals[i];
        const x = center.x + r * (Math.cos(angle) * normal.x + Math.sin(angle) * binormal.x);
        const y = center.y + r * (Math.cos(angle) * normal.y + Math.sin(angle) * binormal.y);
        const z = center.z + r * (Math.cos(angle) * normal.z + Math.sin(angle) * binormal.z);
        vertices.push(x, y, z);
      }
    }
    for (let i = 0; i < segments; i++) {
      for (let j = 0; j < sides; j++) {
        const a = i * (sides + 1) + j;
        const b = a + sides + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return add(parent, geometry, material);
  }

  function bow(parent, x, y, z, size, material) {
    const left = ellipsoid(parent, [x - size * 0.23, y, z], [size * 0.32, size * 0.2, size * 0.12], material, [0, 0, 0.42]);
    const right = ellipsoid(parent, [x + size * 0.23, y, z], [size * 0.32, size * 0.2, size * 0.12], material, [0, 0, -0.42]);
    ellipsoid(parent, [x, y, z + size * 0.075], [size * 0.13, size * 0.14, size * 0.14], navyLight);
    return [left, right];
  }

  // Back hair mass and flowing locks establish the long silhouette visible in the rear view.
  ellipsoid(bot, [0, 0.82, -0.34], [0.88, 1.35, 0.48], hairDeep);
  ellipsoid(bot, [0, 1.62, -0.22], [0.99, 0.78, 0.61], hair);
  [
    [[-0.63, 2.03, -0.24], [-0.99, 1.42, -0.26], [-1.02, 0.65, -0.20], [-0.88, 0.00, -0.04], [-0.70, -0.37, 0.04]],
    [[-0.39, 2.16, -0.34], [-0.72, 1.46, -0.42], [-0.74, 0.72, -0.37], [-0.62, 0.02, -0.14], [-0.43, -0.42, 0.02]],
    [[0.63, 2.03, -0.24], [0.99, 1.42, -0.26], [1.02, 0.65, -0.20], [0.88, 0.00, -0.04], [0.70, -0.37, 0.04]],
    [[0.39, 2.16, -0.34], [0.72, 1.46, -0.42], [0.74, 0.72, -0.37], [0.62, 0.02, -0.14], [0.43, -0.42, 0.02]]
  ].forEach((points, index) => taperedLock(bot, points, index % 2 ? 0.19 : 0.23, index < 2 ? hair : hairLight));

  // Face and rounded crown.
  ellipsoid(bot, [0, 1.34, 0], [0.91, 1.0, 0.67], skin);
  ellipsoid(bot, [0, 1.85, -0.08], [0.98, 0.55, 0.65], hair);
  ellipsoid(bot, [0, 1.96, -0.16], [0.76, 0.33, 0.56], hairLight);

  // Side locks frame the face and fall over the shoulders.
  [
    [[-0.72, 1.96, 0.22], [-0.91, 1.45, 0.45], [-0.88, 0.88, 0.42], [-0.76, 0.32, 0.30], [-0.57, -0.12, 0.20]],
    [[-0.84, 1.55, 0.12], [-1.03, 1.05, 0.18], [-0.97, 0.48, 0.15], [-0.82, 0.05, 0.12], [-0.72, -0.25, 0.20]],
    [[0.72, 1.96, 0.22], [0.91, 1.45, 0.45], [0.88, 0.88, 0.42], [0.76, 0.32, 0.30], [0.57, -0.12, 0.20]],
    [[0.84, 1.55, 0.12], [1.03, 1.05, 0.18], [0.97, 0.48, 0.15], [0.82, 0.05, 0.12], [0.72, -0.25, 0.20]]
  ].forEach((points, index) => taperedLock(bot, points, index % 2 ? 0.14 : 0.18, index < 2 ? hair : hairLight));

  // A soft fringe: separate tapered clumps leave both eyes unobstructed.
  [
    [[-0.72, 2.06, 0.18], [-0.58, 1.79, 0.59], [-0.48, 1.55, 0.67], [-0.39, 1.43, 0.70]],
    [[-0.47, 2.16, 0.28], [-0.32, 1.88, 0.66], [-0.22, 1.63, 0.71], [-0.12, 1.49, 0.72]],
    [[-0.14, 2.20, 0.31], [0.00, 1.91, 0.68], [0.10, 1.67, 0.72], [0.18, 1.50, 0.70]],
    [[0.23, 2.15, 0.28], [0.38, 1.88, 0.66], [0.48, 1.62, 0.69], [0.56, 1.49, 0.65]],
    [[0.59, 2.03, 0.18], [0.70, 1.78, 0.56], [0.78, 1.55, 0.60], [0.82, 1.43, 0.58]]
  ].forEach((points, index) => taperedLock(bot, points, 0.19, index % 2 ? hair : hairLight));

  // Subtle strands and cool-blue reflected highlights.
  tube(bot, [[-0.63, 1.98, 0.39], [-0.49, 1.78, 0.72], [-0.43, 1.60, 0.75]], 0.018, hairHighlight, 24, 6);
  tube(bot, [[0.20, 2.14, 0.39], [0.34, 1.91, 0.71], [0.43, 1.70, 0.73]], 0.016, hairHighlight, 24, 6);
  tube(bot, [[-0.86, 1.25, 0.36], [-0.81, 0.80, 0.31], [-0.68, 0.34, 0.25]], 0.014, hairHighlight, 28, 6);
  tube(bot, [[0.86, 1.25, 0.36], [0.81, 0.80, 0.31], [0.68, 0.34, 0.25]], 0.014, hairHighlight, 28, 6);

  // White maid headband with gathered ruffles.
  const bandPoints = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    const x = -0.88 + t * 1.76;
    const arch = Math.sqrt(Math.max(0, 1 - (x / 0.9) * (x / 0.9)));
    bandPoints.push([x, 1.83 + 0.38 * arch, 0.24 + 0.12 * arch]);
  }
  tube(bot, bandPoints, 0.075, navyLight, 56, 10);
  bandPoints.forEach((point, index) => {
    if (index % 2 === 0) {
      ellipsoid(bot, [point[0], point[1] + 0.015, point[2] + 0.035], [0.105, 0.125, 0.085], lace, [0, 0, (index - 18) * 0.025]);
    }
  });

  // Side hair bows.
  bow(bot, -0.91, 1.52, 0.55, 0.34, hairLight);
  bow(bot, 0.91, 1.52, 0.55, 0.34, hairLight);

  // Large blue anime eyes. Their separate iris groups remain available to the existing pointer tracker.
  [-1, 1].forEach(side => {
    const x = side * 0.36;
    const eyeY = 1.30;
    const eyeZ = 0.665;
    const eye = new THREE.Group();
    eye.position.set(x, eyeY, eyeZ);
    bot.add(eye);
    ellipsoid(eye, [0, 0, 0], [0.17, 0.225, 0.065], eyeWhite);
    tube(eye, [[-0.16, 0.11, 0.045], [-0.10, 0.20, 0.05], [0, 0.225, 0.05], [0.11, 0.18, 0.05], [0.16, 0.09, 0.045]], 0.025, hairDeep, 22, 6);
    state.eyes.push(eye);

    const iris = new THREE.Group();
    iris.position.set(x, eyeY, eyeZ + 0.055);
    bot.add(iris);
    ellipsoid(iris, [0, 0, 0], [0.112, 0.145, 0.04], irisMat);
    ellipsoid(iris, [0, -0.045, 0.036], [0.075, 0.085, 0.025], irisLight);
    ellipsoid(iris, [0, -0.012, 0.055], [0.055, 0.085, 0.021], pupilMat);
    ellipsoid(iris, [-0.034, 0.062, 0.077], [0.028, 0.034, 0.012], sparkleMat);
    ellipsoid(iris, [0.035, -0.045, 0.076], [0.012, 0.015, 0.008], sparkleMat);

    state.pupils.push({
      mesh: iris,
      eye,
      baseX: x,
      baseY: eyeY,
      baseZ: eyeZ + 0.055,
      maxX: 0.052,
      maxY: 0.038,
      offsetX: 0,
      offsetY: 0,
      radiusX: 0.112,
      radiusY: 0.145,
      radiusZ: 0.025,
      normalY: 1,
      worldPosition: new THREE.Vector3()
    });
  });

  // Eyebrows, blush and a small, calm smile.
  tube(bot, [[-0.54, 1.60, 0.66], [-0.40, 1.67, 0.69], [-0.26, 1.64, 0.68]], 0.018, hairDeep, 18, 6);
  tube(bot, [[0.26, 1.64, 0.68], [0.40, 1.67, 0.69], [0.54, 1.60, 0.66]], 0.018, hairDeep, 18, 6);
  ellipsoid(bot, [-0.57, 1.04, 0.615], [0.12, 0.045, 0.012], skinShade);
  ellipsoid(bot, [0.57, 1.04, 0.615], [0.12, 0.045, 0.012], skinShade);
  tube(bot, [[-0.075, 0.91, 0.665], [0, 0.875, 0.68], [0.075, 0.91, 0.665]], 0.012, hairDeep, 16, 6);

  // Neck and navy dress bodice.
  ellipsoid(bot, [0, 0.36, 0.02], [0.19, 0.25, 0.20], skin);
  ellipsoid(bot, [0, 0.13, 0], [0.46, 0.52, 0.34], navy);
  ellipsoid(bot, [-0.48, 0.31, 0.01], [0.27, 0.28, 0.28], navy);
  ellipsoid(bot, [0.48, 0.31, 0.01], [0.27, 0.28, 0.28], navy);

  // Puff sleeves, forearms, lace cuffs and hands.
  [-1, 1].forEach(side => {
    ellipsoid(bot, [side * 0.54, 0.28, 0.08], [0.27, 0.28, 0.30], navyLight, [0, 0, side * -0.16]);
    taperedLock(bot, [
      [side * 0.62, 0.15, 0.10],
      [side * 0.70, -0.08, 0.20],
      [side * 0.76, -0.30, 0.27]
    ], 0.095, skin);
    ellipsoid(bot, [side * 0.77, -0.31, 0.29], [0.105, 0.12, 0.085], skin);
    ellipsoid(bot, [side * 0.68, 0.02, 0.25], [0.16, 0.075, 0.22], lace);
  });

  // White gathered collar and dark ribbon with a blue jewel.
  for (let i = 0; i < 11; i++) {
    const angle = Math.PI + (Math.PI * i) / 10;
    ellipsoid(bot, [Math.cos(angle) * 0.25, 0.50 + Math.sin(angle) * 0.09, 0.31], [0.075, 0.075, 0.055], lace);
  }
  bow(bot, 0, 0.53, 0.43, 0.40, navy);
  ellipsoid(bot, [0, 0.51, 0.56], [0.065, 0.075, 0.035], irisMat);
  ellipsoid(bot, [0, 0.54, 0.59], [0.018, 0.025, 0.012], gold);

  // Flared layered skirt.
  add(bot, new THREE.CylinderGeometry(0.43, 0.91, 0.78, 64, 1, false), navy, [0, -0.39, 0]);
  add(bot, new THREE.CylinderGeometry(0.84, 1.00, 0.18, 64, 1, false), white, [0, -0.80, 0]);
  add(bot, new THREE.CylinderGeometry(0.40, 0.91, 0.08, 64, 1, false), navyLight, [0, -0.76, 0]);

  // Apron: bib, front panel, waist tie and scalloped lower edge.
  const apronShape = new THREE.Shape();
  apronShape.moveTo(-0.20, 0.45);
  apronShape.lineTo(0.20, 0.45);
  apronShape.lineTo(0.36, -0.61);
  apronShape.quadraticCurveTo(0, -0.69, -0.36, -0.61);
  apronShape.closePath();
  const apron = new THREE.Mesh(new THREE.ShapeGeometry(apronShape, 32), white);
  apron.position.z = 0.43;
  bot.add(apron);

  const bibShape = new THREE.Shape();
  bibShape.moveTo(-0.23, 0.49);
  bibShape.lineTo(0.23, 0.49);
  bibShape.lineTo(0.18, 0.08);
  bibShape.quadraticCurveTo(0, 0.01, -0.18, 0.08);
  bibShape.closePath();
  const bib = new THREE.Mesh(new THREE.ShapeGeometry(bibShape, 20), lace);
  bib.position.z = 0.455;
  bot.add(bib);

  tube(bot, [[-0.35, -0.61, 0.46], [-0.22, -0.65, 0.46], [0, -0.67, 0.46], [0.22, -0.65, 0.46], [0.35, -0.61, 0.46]], 0.018, white, 28, 6);
  add(bot, new THREE.CylinderGeometry(0.45, 0.47, 0.115, 48), lace, [0, -0.01, 0.02]);
  bow(bot, -0.49, -0.48, 0.40, 0.30, navy);
  bow(bot, 0.49, -0.48, 0.40, 0.30, navy);

  // Small dark buttons on the blouse.
  [-0.02, 0.13, 0.28].forEach(y => ellipsoid(bot, [0, y, 0.335], [0.027, 0.027, 0.012], shoeMat));

  // White ruffle along the skirt hem, seen from the front and rear.
  for (let i = 0; i < 36; i++) {
    const angle = (Math.PI * 2 * i) / 36;
    const x = Math.cos(angle) * 0.91;
    const z = Math.sin(angle) * 0.40;
    ellipsoid(bot, [x, -0.81, z], [0.105, 0.09, 0.09], lace, [0, -angle, 0]);
  }

  // Stockings, upper frills and navy Mary Jane shoes.
  [-1, 1].forEach(side => {
    const x = side * 0.25;
    add(bot, new THREE.CylinderGeometry(0.105, 0.12, 0.83, 28), lace, [x, -1.30, 0.02]);
    add(bot, new THREE.CylinderGeometry(0.12, 0.12, 0.09, 28), white, [x, -0.91, 0.02]);
    ellipsoid(bot, [x, -1.90, 0.10], [0.205, 0.13, 0.32], shoeMat);
    ellipsoid(bot, [x, -2.005, 0.10], [0.21, 0.045, 0.32], soleMat);
    add(bot, new THREE.BoxGeometry(0.24, 0.045, 0.055), navyLight, [x, -1.82, 0.34], null, [0, 0, 0]);
    ellipsoid(bot, [x, -1.81, 0.37], [0.045, 0.04, 0.025], gold);
    bow(bot, x, -1.99, 0.36, 0.12, navyLight);
  });

  // The original rotating ring is retained as the character's small display base.
  const baseRing = add(bot, new THREE.TorusGeometry(0.82, 0.045, 16, 80), gold, [0, -2.14, -0.08], null, [1.25, 0, 0]);
  state.halo = baseRing;
  return baseRing;
}
