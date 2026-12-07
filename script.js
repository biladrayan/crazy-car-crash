const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const canvas = $("#gameCanvas");
const loadError = $("#loadError");
const QUALITY = {
  low: { pixelRatio: 0.85, shadows: false, shadowSize: 512, traffic: 3 },
  medium: { pixelRatio: 1.15, shadows: true, shadowSize: 1024, traffic: 5 },
  high: { pixelRatio: 1.5, shadows: true, shadowSize: 2048, traffic: 8 }
};
const VEHICLES = {
  apex: { name: "Apex GT", className: "SPORT · BALANCED", color: "#22d3c5", speed: 235, acceleration: 62, handling: 78, length: 4.2, cost: 0 },
  vortex: { name: "Vortex S", className: "SUPERCAR · QUICK", color: "#e9475a", speed: 285, acceleration: 82, handling: 70, length: 4.4, cost: 250 },
  titan: { name: "Titan XR", className: "MUSCLE · TORQUE", color: "#f4b942", speed: 255, acceleration: 75, handling: 58, length: 4.8, cost: 500 }
};
const DIFFICULTIES = {
  easy: { speed: 88, traffic: 0.58, interval: 2.05, trafficCount: 3, reward: 1 },
  medium: { speed: 118, traffic: 0.68, interval: 1.48, trafficCount: 5, reward: 1.25 },
  hard: { speed: 152, traffic: 0.78, interval: 1.04, trafficCount: 8, reward: 1.7 }
};
const LOCATIONS = {
  city: { label: "Modern City", sky: 0x91b6c8, fog: 0x91b6c8, ground: 0x435b49, road: 0x30343a, city: true },
  village: { label: "Village Highway", sky: 0xa2c8ce, fog: 0xa2c8ce, ground: 0x627445, road: 0x35383b, city: false },
  desert: { label: "Desert Highway", sky: 0xd5a97e, fog: 0xd5a97e, ground: 0x9a704a, road: 0x3c3936, city: false },
  mountain: { label: "Mountain Pass", sky: 0x9cafc1, fog: 0x9cafc1, ground: 0x4b6454, road: 0x30383b, city: false },
  coast: { label: "Coastal Route", sky: 0x79b9cb, fog: 0x79b9cb, ground: 0x4d755e, road: 0x33383a, city: false },
  night: { label: "Night City", sky: 0x11192b, fog: 0x11192b, ground: 0x17221e, road: 0x20242b, city: true, night: true }
};
const WEATHER = {
  clear: { fog: 0, ambient: 1.15, sun: 2.1, rain: false },
  rain: { fog: 0.002, ambient: 0.8, sun: 1.05, rain: true },
  fog: { fog: 0.012, ambient: 0.85, sun: 0.85, rain: false },
  storm: { fog: 0.006, ambient: 0.55, sun: 0.45, rain: true }
};
const STORAGE_KEY = "highway-rush-3d-profile-v1";
const SEGMENT_LENGTH = 80;
const SEGMENT_COUNT = 10;
const LANE_WIDTH = 3.5;
const ROAD_WIDTH = 14;

let THREE;
let renderer;
let scene;
let camera;
let world;
let playerCar;
let finishGate;
let sunLight;
let ambientLight;
let rainPoints;
let rainPositions;
let roadSegments = [];
let shared = {};
let qualityName = "medium";
let recommendedQuality = "medium";
let activeLocation = "city";
let activeWeather = "clear";
let selectedVehicle = "apex";
let selectedPaint = VEHICLES.apex.color;
let soundEnabled = true;
let audioContext;
let engineOscillator;
let engineGain;
let musicGain;
let masterGain;
let musicTimer;
let musicStep = 0;
let audioVolume = 0.55;
let frameTime = 0;
let toastTimer;
let input = { throttle: false, brake: false, nitro: false };
let profile = loadProfile();

const game = {
  state: "menu",
  mode: "endless",
  difficulty: "medium",
  speed: 0,
  distance: 0,
  score: 0,
  bonusScore: 0,
  passes: 0,
  timeLeft: 60,
  health: 100,
  fuel: 100,
  nitro: 100,
  lane: 1,
  laneX: 0,
  spawnTimer: 1,
  hitCooldown: 0,
  cameraMode: 0,
  elapsed: 0,
  isNitro: false,
  bestScore: 0
};

function loadProfile() {
  const defaults = {
    level: 1,
    xp: 0,
    coins: 0,
    bestScore: 0,
    bestDistance: 0,
    totalPasses: 0,
    runs: 0,
    careerMission: 0,
    unlockedCars: ["apex"],
    vehicle: "apex",
    paint: VEHICLES.apex.color,
    quality: "auto",
    volume: 55
  };
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    const saved = { ...defaults, ...stored };
    if (!["apex", "vortex", "titan"].includes(saved.vehicle)) saved.vehicle = "apex";
    if (!["auto", "low", "medium", "high"].includes(saved.quality)) saved.quality = "auto";
    if (!Array.isArray(saved.unlockedCars)) saved.unlockedCars = ["apex"];
    saved.unlockedCars = [...new Set(["apex", ...saved.unlockedCars.filter((key) => VEHICLES[key])])];
    if (!Number.isInteger(saved.careerMission) || saved.careerMission < 0) saved.careerMission = 0;
    return saved;
  } catch (error) {
    console.warn("Saved driver profile could not be loaded:", error);
    return defaults;
  }
}

function saveProfile() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch (error) {
    console.warn("Driver profile could not be saved:", error);
    showToast("Progress could not be saved in this browser.");
  }
}

function showLoadError(message) {
  loadError.textContent = message;
  loadError.hidden = false;
  $("#startRace").disabled = true;
  console.error(message);
}

async function boot() {
  try {
    const moduleUrl = "https://cdn.jsdelivr.net/npm/three@0.166.1/build/three.module.js";
    THREE = await import(moduleUrl);
    initializeGame();
  } catch (error) {
    console.error("Three.js failed to initialize:", error);
    showLoadError("The 3D engine could not be loaded. Check your internet connection, then open this project with VS Code Live Server and refresh.");
  }
}

function recommendQuality() {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  if (cores <= 4 || memory <= 4) return "low";
  if (cores >= 8 && memory >= 8) return "high";
  return "medium";
}

function initializeGame() {
  restoreProfile();
  recommendedQuality = recommendQuality();
  $("#recommendedQuality").textContent = recommendedQuality.toUpperCase();
  qualityName = profile.quality === "auto" ? recommendedQuality : profile.quality;
  $("#graphicsSelect").value = profile.quality || "auto";
  $("#volumeSlider").value = profile.volume ?? 55;
  audioVolume = Number($("#volumeSlider").value) / 100;
  $("#volumeValue").textContent = `${$("#volumeSlider").value}%`;

  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: qualityName !== "low",
    powerPreference: "high-performance"
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x91b6c8, 70, 260);
  world = new THREE.Group();
  scene.add(world);
  camera = new THREE.PerspectiveCamera(63, 1, 0.1, 650);
  camera.position.set(0, 5.2, 11);

  ambientLight = new THREE.HemisphereLight(0xd9edff, 0x25321f, 1.15);
  scene.add(ambientLight);
  sunLight = new THREE.DirectionalLight(0xffefd7, 2.1);
  sunLight.position.set(-28, 48, 30);
  scene.add(sunLight);

  createMaterials();
  createRoad();
  createFinishGate();
  createRain();
  createPlayerCar();
  applyGraphics();
  applyEnvironment();
  readMenuConfig();
  updateProfileUi();
  updateVehicleUi();
  bindUi();
  resizeRenderer();
  window.addEventListener("resize", resizeRenderer);
  renderer.setAnimationLoop(renderFrame);
}

function createMaterials() {
  shared.road = new THREE.MeshStandardMaterial({ color: LOCATIONS.city.road, roughness: 0.93 });
  shared.ground = new THREE.MeshStandardMaterial({ color: LOCATIONS.city.ground, roughness: 1 });
  shared.line = new THREE.MeshStandardMaterial({ color: 0xe7e4d8, roughness: 0.75 });
  shared.barrier = new THREE.MeshStandardMaterial({ color: 0x9ba5a8, roughness: 0.65, metalness: 0.18 });
  shared.trunk = new THREE.MeshStandardMaterial({ color: 0x58402f, roughness: 1 });
  shared.leaves = new THREE.MeshStandardMaterial({ color: 0x477854, roughness: 1 });
  shared.building = new THREE.MeshStandardMaterial({ color: 0x59666e, roughness: 0.9 });
  shared.window = new THREE.MeshStandardMaterial({ color: 0x9dcbd8, emissive: 0x213c4a, emissiveIntensity: 0.55, roughness: 0.28, metalness: 0.12 });
  shared.windowLit = new THREE.MeshStandardMaterial({ color: 0xffd891, emissive: 0xa9642c, emissiveIntensity: 0.75, roughness: 0.32 });
  shared.windowFrame = new THREE.MeshStandardMaterial({ color: 0x27343e, roughness: 0.72, metalness: 0.18 });
  shared.facadeTrim = new THREE.MeshStandardMaterial({ color: 0x39464d, roughness: 0.75, metalness: 0.22 });
  shared.tire = new THREE.MeshStandardMaterial({ color: 0x15191e, roughness: 0.88 });
  shared.glass = new THREE.MeshStandardMaterial({ color: 0x10232f, roughness: 0.17, metalness: 0.2 });
  shared.lamp = new THREE.MeshStandardMaterial({ color: 0xffe6a1, emissive: 0xffbd54, emissiveIntensity: 1.2 });
  shared.white = new THREE.MeshStandardMaterial({ color: 0xdce1df, roughness: 0.6 });
}

function makeBox(width, height, depth, material, x, y, z, parent = world) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = qualityName !== "low";
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function createTree(parent, x, z, scale = 1) {
  const tree = new THREE.Group();
  tree.position.set(x, 0, z);
  tree.scale.setScalar(scale);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.23, 1.6, 6), shared.trunk);
  trunk.position.y = 0.8;
  const crown = new THREE.Mesh(new THREE.ConeGeometry(1.05, 2.8, 7), shared.leaves);
  crown.position.y = 2.55;
  tree.add(trunk, crown);
  parent.add(tree);
}

function createBuilding(parent, x, z, variant) {
  const width = 5 + variant * 1.4;
  const height = 7 + variant * 3;
  const depth = 7 + (variant % 2) * 3;
  const material = shared.building.clone();
  material.color.setHex([0x71818a, 0x938477, 0x647985][variant % 3]);
  const buildingGroup = new THREE.Group();
  buildingGroup.position.set(x, 0, z);
  parent.add(buildingGroup);
  const building = makeBox(width, height, depth, material, 0, height / 2, 0, buildingGroup);
  building.castShadow = qualityName !== "low";

  const frontZ = depth / 2 + 0.05;
  const columns = qualityName === "low" ? 2 : Math.max(3, Math.min(6, Math.floor(width / 1.8)));
  const rows = Math.max(2, Math.min(12, Math.floor((height - 1.4) / 2.2)));
  const spacing = width / (columns + 1);
  const windowWidth = Math.min(1.05, spacing * 0.62);
  const windowHeight = 1.05;

  for (let row = 0; row < rows; row += 1) {
    const windowY = 1.55 + row * 2.2;
    for (let col = 0; col < columns; col += 1) {
      const windowX = -width / 2 + (col + 1) * spacing;
      const windowMaterial = (row * 5 + col * 3 + variant) % 7 === 0 ? shared.windowLit : shared.window;
      makeBox(windowWidth + 0.16, windowHeight + 0.16, 0.09, shared.windowFrame, windowX, windowY, frontZ, buildingGroup);
      makeBox(windowWidth, windowHeight, 0.1, windowMaterial, windowX, windowY, frontZ + 0.06, buildingGroup);
    }

    if (row < rows - 1) {
      makeBox(width * 0.94, 0.12, 0.16, shared.facadeTrim, 0, windowY + 1.15, frontZ + 0.02, buildingGroup);
    }
  }

  const roadFacingSide = x > 0 ? -1 : 1;
  const sideX = roadFacingSide * (width / 2 + 0.05);
  for (let row = 0; row < rows; row += 1) {
    const windowY = 1.55 + row * 2.2;
    for (const sideZ of [-depth * 0.23, depth * 0.23]) {
      makeBox(0.09, 0.9, 0.78, shared.windowFrame, sideX, windowY, sideZ, buildingGroup);
      makeBox(0.1, 0.76, 0.64, shared.window, sideX + roadFacingSide * 0.06, windowY, sideZ, buildingGroup);
    }
  }

  makeBox(width + 0.5, 0.28, depth + 0.5, shared.facadeTrim, 0, height + 0.12, 0, buildingGroup);
  makeBox(2.1, 2.2, 0.12, shared.windowFrame, 0, 1.1, frontZ + 0.08, buildingGroup);
  makeBox(1.6, 1.8, 0.12, shared.glass, 0, 1.1, frontZ + 0.16, buildingGroup);
  makeBox(2.5, 0.14, 0.2, shared.facadeTrim, 0, 2.28, frontZ + 0.12, buildingGroup);

  const rooftopUnit = makeBox(width * 0.25, 0.8, depth * 0.3, shared.facadeTrim, width * 0.24, height + 0.62, -depth * 0.18, buildingGroup);
  rooftopUnit.castShadow = qualityName !== "low";
  return buildingGroup;
}

function createStreetlight(parent, x, z) {
  const poleMaterial = shared.barrier;
  makeBox(0.12, 6.5, 0.12, poleMaterial, x, 3.25, z, parent);
  const arm = makeBox(1.3, 0.12, 0.12, poleMaterial, x + Math.sign(-x) * 0.6, 6.35, z, parent);
  arm.rotation.z = Math.sign(-x) * -0.12;
  const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.12, 0.4), shared.lamp);
  bulb.position.set(x + Math.sign(-x) * 1.1, 6.25, z);
  parent.add(bulb);
}

function createRoadSegment(index) {
  const group = new THREE.Group();
  group.position.z = SEGMENT_LENGTH - index * SEGMENT_LENGTH;

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(340, SEGMENT_LENGTH), shared.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.08, -SEGMENT_LENGTH / 2);
  group.add(ground);

  const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, SEGMENT_LENGTH), shared.road);
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(0, 0, -SEGMENT_LENGTH / 2);
  asphalt.receiveShadow = true;
  group.add(asphalt);

  for (let laneLine = 0; laneLine < 3; laneLine += 1) {
    const x = -ROAD_WIDTH / 2 + LANE_WIDTH * (laneLine + 1);
    for (let dash = 0; dash < 4; dash += 1) {
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.025, 5.6), shared.line);
      marker.position.set(x, 0.022, -7 - dash * 20);
      group.add(marker);
    }
  }

  for (const side of [-1, 1]) {
    const barrierX = side * (ROAD_WIDTH / 2 + 0.65);
    makeBox(0.35, 0.9, SEGMENT_LENGTH, shared.barrier, barrierX, 0.45, -SEGMENT_LENGTH / 2, group);
    makeBox(0.18, 0.22, SEGMENT_LENGTH, shared.white, barrierX, 0.98, -SEGMENT_LENGTH / 2, group);
    if (index % 2 === 0) createStreetlight(group, side * 9.2, -30);

    for (let object = 0; object < 2; object += 1) {
      const z = -12 - object * 39;
      if (activeLocation === "desert" || activeLocation === "mountain") {
        const rockMaterial = shared.trunk;
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.8 + (object % 2), 0), rockMaterial);
        rock.position.set(side * (12 + object * 3), 0.8, z);
        rock.scale.y = 0.85;
        group.add(rock);
      } else {
        createTree(group, side * (12 + object * 3), z, 0.8 + (object % 2) * 0.18);
      }
    }

    if (index % 2 === 1 && (activeLocation === "city" || activeLocation === "night")) {
      createBuilding(group, side * (25 + index % 4 * 3), -25, index);
    } else if (index % 3 === 0 && activeLocation === "village") {
      const houseMaterial = new THREE.MeshStandardMaterial({ color: 0xb69b77, roughness: 0.95 });
      makeBox(8, 5, 7, houseMaterial, side * 21, 2.5, -30, group);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(6.3, 2.4, 4), new THREE.MeshStandardMaterial({ color: 0x69473e }));
      roof.position.set(side * 21, 6.2, -30);
      roof.rotation.y = Math.PI / 4;
      group.add(roof);
    }
  }
  world.add(group);
  return group;
}

function createRoad() {
  roadSegments = [];
  for (let i = 0; i < SEGMENT_COUNT; i += 1) roadSegments.push(createRoadSegment(i));
}

function createFinishGate() {
  finishGate = new THREE.Group();
  for (const side of [-1, 1]) {
    makeBox(0.55, 6, 0.65, shared.barrier, side * 6.55, 3, 0, finishGate);
  }
  makeBox(14, 0.5, 0.7, shared.barrier, 0, 5.85, 0, finishGate);
  for (let tile = 0; tile < 14; tile += 1) {
    const material = tile % 2 === 0
      ? new THREE.MeshStandardMaterial({ color: 0xf3f4ed, emissive: 0x191919 })
      : new THREE.MeshStandardMaterial({ color: 0x1b2028 });
    makeBox(1, 0.42, 0.08, material, -6.5 + tile, 5.45, -0.39, finishGate);
  }
  finishGate.visible = false;
  scene.add(finishGate);
}

function createRain() {
  const count = 520;
  const geometry = new THREE.BufferGeometry();
  rainPositions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 90;
    rainPositions[i * 3 + 1] = Math.random() * 38;
    rainPositions[i * 3 + 2] = -Math.random() * 120 + 20;
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  const pointsMaterial = new THREE.PointsMaterial({ color: 0xb8dcf5, size: 0.11, transparent: true, opacity: 0.7 });
  rainPoints = new THREE.Points(geometry, pointsMaterial);
  rainPoints.visible = false;
  scene.add(rainPoints);
}

function createCar(vehicle, paint, traffic = false, truck = false) {
  const group = new THREE.Group();
  const bodyWidth = truck ? 2.7 : 1.95;
  const bodyLength = truck ? 5.4 : vehicle.length;
  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: paint,
    metalness: 0.52,
    roughness: 0.27,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2
  });
  const body = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth, truck ? 1.2 : 0.65, bodyLength), bodyMaterial);
  body.position.y = truck ? 0.92 : 0.7;
  body.castShadow = true;
  group.add(body);

  const roofMaterial = new THREE.MeshStandardMaterial({ color: truck ? paint : 0x15252e, metalness: 0.3, roughness: 0.22 });
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * (truck ? 0.88 : 0.76), truck ? 1.7 : 0.67, bodyLength * (truck ? 0.5 : 0.48)),
    roofMaterial
  );
  roof.position.set(0, truck ? 2.2 : 1.31, truck ? -0.2 : 0.12);
  group.add(roof);

  if (truck) {
    const cargo = new THREE.Mesh(new THREE.BoxGeometry(bodyWidth * 0.96, 2.1, 3.4), new THREE.MeshStandardMaterial({ color: paint, roughness: 0.76 }));
    cargo.position.set(0, 2.55, 1.1);
    group.add(cargo);
  }

  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(bodyWidth * 0.68, truck ? 0.65 : 0.36, bodyLength * 0.16),
    shared.glass
  );
  glass.position.set(0, truck ? 2.13 : 1.4, -bodyLength * 0.21);
  group.add(glass);

  const wheels = [];
  const wheelGeometry = new THREE.CylinderGeometry(truck ? 0.5 : 0.39, truck ? 0.5 : 0.39, 0.3, 12);
  for (const side of [-1, 1]) {
    for (const axle of [-1, 1]) {
      const wheel = new THREE.Mesh(wheelGeometry, shared.tire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * (bodyWidth * 0.49), truck ? 0.5 : 0.39, axle * bodyLength * 0.31);
      wheel.castShadow = true;
      group.add(wheel);
      wheels.push(wheel);
    }
  }

  const frontLight = new THREE.MeshStandardMaterial({ color: 0xffe6a1, emissive: 0xffc867, emissiveIntensity: 2.6 });
  const brakeLight = new THREE.MeshStandardMaterial({ color: 0xf13e4e, emissive: 0xe51932, emissiveIntensity: 1.4 });
  for (const side of [-1, 1]) {
    const headlamp = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.13, 0.1), frontLight);
    headlamp.position.set(side * bodyWidth * 0.32, 0.78, -bodyLength / 2 - 0.025);
    group.add(headlamp);
    const tailLamp = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.09), brakeLight);
    tailLamp.position.set(side * bodyWidth * 0.32, 0.74, bodyLength / 2 + 0.025);
    group.add(tailLamp);
  }

  if (!traffic) {
    for (const side of [-1, 1]) {
      const headlight = new THREE.SpotLight(0xd8f2ff, 18, 72, Math.PI / 6, 0.5, 1.2);
      headlight.position.set(side * 0.62, 0.8, -bodyLength / 2);
      headlight.target.position.set(side * 0.8, 0.25, -45);
      group.add(headlight, headlight.target);
    }
    const glow = new THREE.PointLight(0x42c8ff, 0, 12);
    glow.position.set(0, 0.5, bodyLength / 2);
    group.add(glow);
    group.userData.boostGlow = glow;
  }
  group.userData.wheels = wheels;
  group.userData.paintMaterial = bodyMaterial;
  group.userData.bodyLength = bodyLength;
  group.userData.vehicleKey = vehicle.key;
  return group;
}

function createPlayerCar() {
  if (playerCar) scene.remove(playerCar);
  const car = VEHICLES[selectedVehicle];
  car.key = selectedVehicle;
  playerCar = createCar(car, selectedPaint);
  playerCar.position.set(0, 0, 0);
  scene.add(playerCar);
}

function applyGraphics() {
  const settings = QUALITY[qualityName] || QUALITY.medium;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, settings.pixelRatio));
  renderer.shadowMap.enabled = settings.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sunLight.castShadow = settings.shadows;
  if (settings.shadows) {
    sunLight.shadow.mapSize.set(settings.shadowSize, settings.shadowSize);
    sunLight.shadow.camera.left = -35;
    sunLight.shadow.camera.right = 35;
    sunLight.shadow.camera.top = 40;
    sunLight.shadow.camera.bottom = -40;
    sunLight.shadow.bias = -0.0003;
  }
  for (const segment of roadSegments) {
    segment.traverse((object) => {
      if (object.isMesh) object.castShadow = settings.shadows;
    });
  }
  if (rainPoints && qualityName === "low") rainPoints.visible = false;
}

function applyEnvironment() {
  if (!scene) return;
  const location = LOCATIONS[activeLocation] || LOCATIONS.city;
  const weather = WEATHER[activeWeather] || WEATHER.clear;
  const isNight = Boolean(location.night);
  const skyColor = isNight ? location.sky : activeWeather === "storm" ? 0x566273 : activeWeather === "rain" ? 0x8297a4 : location.sky;
  scene.background = new THREE.Color(skyColor);
  scene.fog.color.setHex(activeWeather === "fog" ? 0xc2cbd0 : location.fog);
  scene.fog.density = weather.fog;
  scene.fog.near = activeWeather === "fog" ? 16 : 75;
  scene.fog.far = activeWeather === "fog" ? 105 : 270;
  ambientLight.intensity = isNight ? 0.52 : weather.ambient;
  sunLight.intensity = isNight ? 0.34 : weather.sun;
  sunLight.color.setHex(isNight ? 0x90b9ff : activeWeather === "storm" ? 0x9eb0c8 : 0xffefd7);
  shared.ground.color.setHex(location.ground);
  shared.road.color.setHex(location.road);
  if (rainPoints) rainPoints.visible = weather.rain && qualityName !== "low";
}

function resizeRenderer() {
  if (!renderer) return;
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

function readMenuConfig() {
  const previousLocation = activeLocation;
  const previousVehicle = selectedVehicle;
  const location = $("#locationSelect").value;
  const weather = $("#weatherSelect").value;
  const mode = $("#modeSelect").value;
  const carKey = $("#garageCarSelect").value;
  const difficulty = $("#difficultySelect").value;

  activeLocation = location;
  activeWeather = weather;
  selectedVehicle = carKey;
  game.mode = mode;
  game.difficulty = difficulty;

  const careerGoal = getCareerGoal();
  const mission = {
    endless: ["ENDLESS HIGHWAY", "Stay sharp. How far can you make it?"],
    career: [`CAREER · MISSION ${profile.careerMission + 1}`, `Pass ${careerGoal.passes} cars and cover ${(careerGoal.distance / 1000).toFixed(1)} km.`],
    time: ["TIME TRIAL", "Reach 2 km before the 60-second timer runs out."],
    challenge: ["TRAFFIC CHALLENGE", "Pass 15 vehicles to complete your run."]
  }[mode];
  $("#missionTitle").textContent = mission[0];
  $("#missionText").textContent = mission[1];
  $("#showcaseVehicle").textContent = `${VEHICLES[selectedVehicle].name.toUpperCase()} · HIGHWAY SERIES`;
  if (scene && previousLocation !== location) rebuildRoad();
  if (scene) applyEnvironment();
  if (playerCar && previousVehicle !== carKey) replacePlayerCar();
  updateVehicleUi();
}

function rebuildRoad() {
  for (const segment of roadSegments) {
    world.remove(segment);
    segment.traverse((object) => {
      if (!object.isMesh) return;
      object.geometry.dispose();
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!Object.values(shared).includes(material)) material.dispose();
      }
    });
  }
  createRoad();
}

function updateVehicleUi() {
  const vehicle = VEHICLES[selectedVehicle];
  if (!vehicle) return;
  $("#garageCarName").textContent = vehicle.name.toUpperCase();
  $("#garageCarClass").textContent = vehicle.className;
  $("#showcaseVehicle").textContent = `${vehicle.name.toUpperCase()} · HIGHWAY SERIES`;
  $("#vehicleHudName").textContent = vehicle.name.toUpperCase();
  $("#statSpeed").style.width = `${Math.min(100, vehicle.speed / 3)}%`;
  $("#statAccel").style.width = `${vehicle.acceleration}%`;
  $("#statHandling").style.width = `${vehicle.handling}%`;
  const isUnlocked = profile.unlockedCars.includes(selectedVehicle);
  const option = $("#garageCarSelect").querySelector(`option[value="${selectedVehicle}"]`);
  option.textContent = isUnlocked
    ? `${vehicle.name} · ${vehicle.className.split(" · ")[0]}`
    : `${vehicle.name} · LOCKED · ${vehicle.cost} ◈`;
  $("#unlockVehicle").hidden = isUnlocked;
  $("#unlockVehicle").textContent = `UNLOCK FOR ${vehicle.cost} ◈`;
  $$(".paint-swatch").forEach((swatch) => {
    swatch.disabled = !isUnlocked;
    swatch.classList.toggle("is-selected", swatch.dataset.paint === selectedPaint);
  });
}

function replacePlayerCar() {
  const oldX = playerCar.position.x;
  scene.remove(playerCar);
  disposeCar(playerCar);
  const vehicle = VEHICLES[selectedVehicle];
  vehicle.key = selectedVehicle;
  playerCar = createCar(vehicle, selectedPaint);
  playerCar.position.set(oldX, 0, 0);
  scene.add(playerCar);
}

function updateProfileUi() {
  $("#playerLevel").textContent = String(profile.level).padStart(2, "0");
  $("#coinCount").textContent = profile.coins.toLocaleString();
  game.bestScore = profile.bestScore;
  $("#bestValue").textContent = profile.bestScore.toLocaleString();
}

function setTab(tab) {
  $$(".menu-tab").forEach((button) => button.classList.toggle("is-active", button.dataset.tab === tab));
  $$(".menu-view").forEach((view) => {
    const active = view.dataset.view === tab;
    view.classList.toggle("is-active", active);
    view.hidden = !active;
  });
  if (tab === "garage") updateVehicleUi();
}

function bindUi() {
  $$(".menu-tab").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
  $("#modeSelect").addEventListener("change", readMenuConfig);
  $("#difficultySelect").addEventListener("change", readMenuConfig);
  $("#locationSelect").addEventListener("change", readMenuConfig);
  $("#weatherSelect").addEventListener("change", readMenuConfig);
  $("#garageCarSelect").addEventListener("change", () => {
    selectedVehicle = $("#garageCarSelect").value;
    const unlocked = profile.unlockedCars.includes(selectedVehicle);
    if (unlocked) {
      profile.vehicle = selectedVehicle;
      profile.paint = VEHICLES[selectedVehicle].color;
      selectedPaint = profile.paint;
    } else {
      selectedPaint = VEHICLES[selectedVehicle].color;
    }
    $$(".paint-swatch").forEach((swatch) => swatch.classList.toggle("is-selected", swatch.dataset.paint === selectedPaint));
    replacePlayerCar();
    updateVehicleUi();
    saveProfile();
  });
  $("#unlockVehicle").addEventListener("click", unlockSelectedVehicle);
  $$(".paint-swatch").forEach((swatch) => swatch.addEventListener("click", () => {
    selectedPaint = swatch.dataset.paint;
    profile.paint = selectedPaint;
    $$(".paint-swatch").forEach((item) => item.classList.toggle("is-selected", item === swatch));
    replacePlayerCar();
    saveProfile();
    showToast("Paint updated.");
  }));
  $("#graphicsSelect").addEventListener("change", () => {
    profile.quality = $("#graphicsSelect").value;
    qualityName = profile.quality === "auto" ? recommendedQuality : profile.quality;
    applyGraphics();
    saveProfile();
    showToast(`Graphics set to ${qualityName.toUpperCase()}.`);
  });
  $("#volumeSlider").addEventListener("input", () => {
    audioVolume = Number($("#volumeSlider").value) / 100;
    $("#volumeValue").textContent = `${$("#volumeSlider").value}%`;
    profile.volume = Number($("#volumeSlider").value);
    updateMasterVolume();
    saveProfile();
  });
  $("#soundToggle").addEventListener("click", toggleSound);
  $("#startRace").addEventListener("click", startRace);
  $("#pauseButton").addEventListener("click", togglePause);
  $("#cameraButton").addEventListener("click", cycleCamera);
  $("#nitroButton").addEventListener("pointerdown", () => setNitro(true));
  $("#nitroButton").addEventListener("pointerup", () => setNitro(false));
  $("#nitroButton").addEventListener("pointerleave", () => setNitro(false));
  $("#modalPrimary").addEventListener("click", () => {
    if (game.state === "paused") resumeRace();
    else startRace();
  });
  $("#modalSecondary").addEventListener("click", returnToMenu);

  $$(".touch-controls button").forEach((button) => {
    const action = button.dataset.drive;
    if (action === "left" || action === "right") {
      button.addEventListener("pointerdown", () => steer(action === "left" ? -1 : 1));
    } else {
      button.addEventListener("pointerdown", () => {
        input[action] = true;
        if (action === "nitro") setNitro(true);
      });
      const stop = () => {
        input[action] = false;
        if (action === "nitro") setNitro(false);
      };
      button.addEventListener("pointerup", stop);
      button.addEventListener("pointercancel", stop);
      button.addEventListener("pointerleave", stop);
    }
  });

  document.addEventListener("keydown", handleKeyDown);
  document.addEventListener("keyup", handleKeyUp);
  window.addEventListener("blur", () => {
    input = { throttle: false, brake: false, nitro: false };
    setNitro(false);
  });
}

function handleKeyDown(event) {
  const key = event.key.toLowerCase();
  if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(key)) event.preventDefault();
  if ((key === "a" || key === "arrowleft") && !event.repeat) steer(-1);
  if ((key === "d" || key === "arrowright") && !event.repeat) steer(1);
  if (key === "w" || key === "arrowup") input.throttle = true;
  if (key === "s" || key === "arrowdown") input.brake = true;
  if (key === "shift") setNitro(true);
  if (key === "c" && !event.repeat) cycleCamera();
  if (key === "escape" || key === " ") {
    if (game.state === "running" || game.state === "paused") togglePause();
  }
  if (key === "enter" && game.state === "menu") startRace();
  if (key === "enter" && game.state === "paused") resumeRace();
  if (key === "enter" && game.state === "results") startRace();
}

function handleKeyUp(event) {
  const key = event.key.toLowerCase();
  if (key === "w" || key === "arrowup") input.throttle = false;
  if (key === "s" || key === "arrowdown") input.brake = false;
  if (key === "shift") setNitro(false);
}

function steer(direction) {
  if (game.state !== "running") return;
  game.lane = THREE.MathUtils.clamp(game.lane + direction, 0, 3);
}

function startRace() {
  readMenuConfig();
  if (!profile.unlockedCars.includes(selectedVehicle)) {
    setTab("garage");
    showToast(`Unlock the ${VEHICLES[selectedVehicle].name} before driving it.`);
    return;
  }
  const options = DIFFICULTIES[game.difficulty];
  game.state = "running";
  game.speed = options.speed;
  game.distance = 0;
  game.score = 0;
  game.bonusScore = 0;
  game.passes = 0;
  game.timeLeft = 60;
  game.health = 100;
  game.fuel = 100;
  game.nitro = 100;
  game.lane = 1;
  game.laneX = lanePosition(game.lane);
  game.spawnTimer = 1.25;
  game.hitCooldown = 0;
  game.elapsed = 0;
  game.isNitro = false;
  game.gear = 1;
  finishGate.visible = false;
  game.bestScore = profile.bestScore;
  input = { throttle: false, brake: false, nitro: false };
  clearTraffic();

  playerCar.position.set(game.laneX, 0, 0);
  playerCar.rotation.set(0, 0, 0);
  $("#raceModeLabel").textContent = game.mode === "endless" ? "ENDLESS HIGHWAY" : game.mode === "time" ? "TIME TRIAL" : "TRAFFIC CHALLENGE";
  $("#raceLocationLabel").textContent = LOCATIONS[activeLocation].label.toUpperCase();
  $("#vehicleHudName").textContent = VEHICLES[selectedVehicle].name.toUpperCase();
  $("#mainMenu").hidden = true;
  $("#raceHud").hidden = false;
  $("#raceModal").hidden = true;
  updateHud();
  startAudio();
  showToast(`${VEHICLES[selectedVehicle].name} ready. Find your line.`);
}

function lanePosition(lane) {
  return (lane - 1.5) * LANE_WIDTH;
}

function togglePause() {
  if (game.state === "running") {
    game.state = "paused";
    input.throttle = false;
    input.brake = false;
    setNitro(false);
    $("#modalEyebrow").textContent = "RACE PAUSED";
    $("#modalTitle").innerHTML = "TAKE A<br><em>BREATHER.</em>";
    $("#modalMessage").textContent = "Your run is paused. The road will be here when you're ready.";
    $("#resultSummary").hidden = true;
    $("#modalPrimary").querySelector("span").textContent = "RESUME RACE";
    $("#modalSecondary").hidden = false;
    $("#raceModal").hidden = false;
  } else if (game.state === "paused") {
    resumeRace();
  }
}

function resumeRace() {
  game.state = "running";
  $("#raceModal").hidden = true;
  frameTime = performance.now();
}

function returnToMenu() {
  game.state = "menu";
  finishGate.visible = false;
  setNitro(false);
  clearTraffic();
  $("#raceHud").hidden = true;
  $("#raceModal").hidden = true;
  $("#mainMenu").hidden = false;
  $("#modalSecondary").hidden = false;
  frameTime = performance.now();
}

function endRace(won, message) {
  if (game.state !== "running") return;
  game.state = "results";
  setNitro(false);
  $("#modalEyebrow").textContent = won ? "RUN COMPLETE" : "RACE OVER";
  $("#modalTitle").innerHTML = won ? "ROAD<br><em>CONQUERED.</em>" : "RUN<br><em>ENDED.</em>";
  $("#modalMessage").textContent = message;
  $("#modalPrimary").querySelector("span").textContent = "RACE AGAIN";
  $("#modalSecondary").hidden = false;
  $("#resultSummary").hidden = false;

  const reward = Math.max(25, Math.floor((game.score / 30 + game.distance / 80) * DIFFICULTIES[game.difficulty].reward) + (won ? 50 : 0));
  profile.coins += reward;
  profile.xp += Math.max(25, Math.floor(game.distance / 5));
  profile.level = Math.floor(profile.xp / 1500) + 1;
  if (won && game.mode === "career") profile.careerMission += 1;
  profile.bestScore = Math.max(profile.bestScore, game.score);
  profile.bestDistance = Math.max(profile.bestDistance, Math.floor(game.distance));
  profile.totalPasses += game.passes;
  profile.runs += 1;
  saveProfile();
  updateProfileUi();

  $("#resultDistance").textContent = `${(game.distance / 1000).toFixed(2)} km`;
  $("#resultScore").textContent = game.score.toLocaleString();
  $("#resultPasses").textContent = String(game.passes);
  $("#resultCoins").textContent = `+${reward} ◈`;
  $("#raceModal").hidden = false;
}

function cycleCamera() {
  game.cameraMode = (game.cameraMode + 1) % 4;
  const names = ["CHASE CAM", "COCKPIT CAM", "BUMPER CAM", "CINEMATIC CAM"];
  $("#cameraButton").innerHTML = `${names[game.cameraMode]} <b>C</b>`;
  showToast(names[game.cameraMode]);
}

function spawnTraffic() {
  const maxTraffic = QUALITY[qualityName].traffic;
  const difficulty = DIFFICULTIES[game.difficulty];
  const density = Math.min(maxTraffic, difficulty.trafficCount);
  if (traffic.length >= density) return;

  const candidates = [0, 1, 2, 3].filter((lane) => !traffic.some((car) => car.lane === lane && car.mesh.position.z < -55));
  if (!candidates.length) return;
  const lane = candidates[Math.floor(Math.random() * candidates.length)];
  const isTruck = Math.random() < (game.difficulty === "hard" ? 0.34 : 0.2);
  const colors = [0xff5d68, 0x5589ff, 0xf2bb56, 0xdfe7ee, 0x8c74db, 0x48a87b];
  const trafficVehicle = {
    key: "traffic",
    length: isTruck ? 5.4 : 4.1
  };
  const mesh = createCar(trafficVehicle, `#${colors[Math.floor(Math.random() * colors.length)].toString(16)}`, true, isTruck);
  mesh.position.set(lanePosition(lane), 0, -90 - Math.random() * 55);
  scene.add(mesh);
  const marker = document.createElement("span");
  marker.className = "radar-traffic";
  $("#radarTrack").append(marker);
  traffic.push({
    mesh,
    marker,
    lane,
    targetLane: lane,
    isTruck,
    speed: game.speed * difficulty.traffic * (isTruck ? 0.72 : 0.88 + Math.random() * 0.17),
    changeTimer: 3 + Math.random() * 5,
    passed: false
  });
}

let traffic = [];

function clearTraffic() {
  if (!scene) return;
  for (const car of traffic) {
    scene.remove(car.mesh);
    car.marker.remove();
    disposeCar(car.mesh);
  }
  traffic = [];
}

function disposeCar(car) {
  car.traverse((object) => {
    if (!object.isMesh) return;
    object.geometry.dispose();
    if (Array.isArray(object.material)) object.material.forEach((material) => material.dispose());
    else if (object.material !== shared.tire && object.material !== shared.glass && object.material !== shared.lamp) object.material.dispose();
  });
}

function updateTraffic(delta) {
  const playerSpeed = game.speed;
  const playerX = playerCar.position.x;
  const playerZ = playerCar.position.z;
  game.hitCooldown = Math.max(0, game.hitCooldown - delta);

  for (let index = traffic.length - 1; index >= 0; index -= 1) {
    const car = traffic[index];
    const relativeSpeed = (playerSpeed - car.speed) * 0.17;
    car.mesh.position.z += relativeSpeed * delta;
    car.changeTimer -= delta;

    if (car.changeTimer <= 0 && Math.random() < 0.45) {
      const options = [car.lane - 1, car.lane + 1].filter((lane) => lane >= 0 && lane < 4);
      const safe = options.filter((lane) => !traffic.some((other) =>
        other !== car && other.targetLane === lane && Math.abs(other.mesh.position.z - car.mesh.position.z) < 14
      ));
      if (safe.length) {
        car.targetLane = safe[Math.floor(Math.random() * safe.length)];
        car.lane = car.targetLane;
      }
      car.changeTimer = 4 + Math.random() * 6;
    }

    const targetX = lanePosition(car.targetLane);
    car.mesh.position.x += (targetX - car.mesh.position.x) * Math.min(1, delta * 2.2);
    car.mesh.userData.wheels.forEach((wheel) => { wheel.rotation.x -= relativeSpeed * delta; });

    const lateralDistance = Math.abs(car.mesh.position.x - playerX);
    const longitudinalDistance = Math.abs(car.mesh.position.z - playerZ);
    if (lateralDistance < 2.25 && longitudinalDistance < 3.1 && game.hitCooldown === 0) {
      game.health = Math.max(0, game.health - 36);
      game.speed = Math.max(45, game.speed * 0.64);
      game.hitCooldown = 1.25;
      playerCar.rotation.z = (Math.random() > 0.5 ? 1 : -1) * 0.16;
      car.mesh.position.z += 5;
      showToast("COLLISION · VEHICLE DAMAGED");
      playImpactSound();
      if (game.health <= 0) {
        endRace(false, "Your car has taken too much damage. Head back to the garage and try a cleaner line.");
        return;
      }
    }

    if (!car.passed && car.mesh.position.z > 3.6) {
      car.passed = true;
      game.passes += 1;
      game.bonusScore += 125;
      if (lateralDistance < 4.1) {
        game.bonusScore += 75;
        showToast("CLEAN PASS · NEAR-MISS BONUS +75");
      }
    }

    if (car.mesh.position.z > 38 || car.mesh.position.z < -260) {
      scene.remove(car.mesh);
      car.marker.remove();
      disposeCar(car.mesh);
      traffic.splice(index, 1);
    }
  }
}

function updateRace(delta) {
  const difficulty = DIFFICULTIES[game.difficulty];
  const vehicle = VEHICLES[selectedVehicle];
  const cap = vehicle.speed + (game.isNitro ? 55 : 0);

  game.elapsed += delta;
  if (input.brake) game.speed = Math.max(0, game.speed - 125 * delta);
  else if (input.throttle) game.speed = Math.min(cap, game.speed + vehicle.acceleration * delta);
  else game.speed = Math.max(difficulty.speed * 0.65, game.speed - 3.5 * delta);

  if (game.isNitro && game.nitro > 0) {
    game.speed = Math.min(cap, game.speed + 38 * delta);
    game.nitro = Math.max(0, game.nitro - 34 * delta);
  } else {
    game.nitro = Math.min(100, game.nitro + 10 * delta);
  }

  game.distance += game.speed / 3.6 * delta;
  game.score = Math.floor(game.distance * 1.3) + game.bonusScore;
  game.fuel = Math.max(0, game.fuel - delta * (0.055 + game.speed / 12000));
  if (game.fuel <= 0) {
    endRace(false, "You ran out of fuel before reaching the finish. Refuel and take another run.");
    return;
  }

  const travel = game.speed * 0.17 * delta;
  for (const segment of roadSegments) {
    segment.position.z += travel;
    if (segment.position.z > SEGMENT_LENGTH * 1.5) segment.position.z -= SEGMENT_LENGTH * SEGMENT_COUNT;
  }

  const targetX = lanePosition(game.lane);
  game.laneX = THREE.MathUtils.damp(game.laneX, targetX, 4.5 + vehicle.handling / 24, delta);
  playerCar.position.x = game.laneX;
  playerCar.position.z = 0;
  playerCar.rotation.z = THREE.MathUtils.damp(playerCar.rotation.z, 0, 5, delta);
  playerCar.rotation.y = THREE.MathUtils.damp(playerCar.rotation.y, (targetX - game.laneX) * -0.025, 4, delta);
  playerCar.userData.wheels.forEach((wheel) => { wheel.rotation.x -= travel / 0.39; });
  playerCar.userData.boostGlow.intensity = game.isNitro ? 3.2 : 0;
  if (finishGate) {
    const finishDistance = Math.max(0, 2000 - game.distance);
    finishGate.visible = game.mode === "time" && finishDistance < 650;
    finishGate.position.z = -finishDistance * 0.35;
  }
  game.hitCooldown = Math.max(0, game.hitCooldown - delta);

  if (rainPoints && rainPoints.visible) updateRain(delta, travel);
  game.spawnTimer -= delta;
  if (game.spawnTimer <= 0) {
    spawnTraffic();
    game.spawnTimer = Math.max(0.62, difficulty.interval * (game.speed / difficulty.speed) ** -0.35) + Math.random() * 0.35;
  }
  updateTraffic(delta);
  if (game.state !== "running") return;

  if (game.mode === "time") {
    game.timeLeft = Math.max(0, game.timeLeft - delta);
    if (game.distance >= 2000) {
      endRace(true, "Two kilometres in under a minute. That's a finish worthy of the record books.");
      return;
    }
    if (game.timeLeft <= 0) {
      endRace(false, "The clock ran out. Build speed earlier and keep your line clean next time.");
      return;
    }
  } else if (game.mode === "career") {
    const goal = getCareerGoal();
    if (game.passes >= goal.passes && game.distance >= goal.distance) {
      endRace(true, `Career mission complete. Mission ${profile.careerMission + 2} is ready in your next run.`);
      return;
    }
  } else if (game.mode === "challenge" && game.passes >= 15) {
    endRace(true, "Fifteen clean passes. The highway belongs to you.");
    return;
  }

  updateHud();
}

function updateRain(delta, travel) {
  for (let i = 0; i < rainPositions.length; i += 3) {
    rainPositions[i + 1] -= 29 * delta;
    rainPositions[i + 2] += travel * 0.65;
    if (rainPositions[i + 1] < 0 || rainPositions[i + 2] > 22) {
      rainPositions[i] = (Math.random() - 0.5) * 90;
      rainPositions[i + 1] = 24 + Math.random() * 16;
      rainPositions[i + 2] = -100 - Math.random() * 50;
    }
  }
  rainPoints.geometry.attributes.position.needsUpdate = true;
}

function updateHud() {
  const speed = Math.round(game.speed);
  const gear = speed < 40 ? 1 : speed < 80 ? 2 : speed < 125 ? 3 : speed < 170 ? 4 : speed < 215 ? 5 : speed < 255 ? 6 : 7;
  if (game.state === "running" && gear !== game.gear) playShiftSound();
  game.gear = gear;
  $("#speedValue").textContent = String(speed).padStart(3, "0");
  $("#distanceValue").textContent = (game.distance / 1000).toFixed(2);
  $("#scoreValue").textContent = game.score.toLocaleString();
  $("#bestValue").textContent = Math.max(profile.bestScore, game.bestScore).toLocaleString();
  $("#rpmValue").textContent = (1.2 + speed / 48).toFixed(1);
  $("#gearValue").textContent = String(gear);
  $("#rpmBar").style.width = `${Math.min(100, speed / VEHICLES[selectedVehicle].speed * 100)}%`;
  $("#healthBar").style.width = `${game.health}%`;
  $("#healthBar").style.background = game.health < 35 ? "#ff5868" : "var(--mint)";
  $("#fuelBar").style.width = `${game.fuel}%`;
  $("#nitroBar").style.width = `${game.nitro}%`;
  $("#nitroValue").textContent = `${Math.round(game.nitro)}%`;
  if (game.mode === "time") {
    $("#objectiveLabel").textContent = "TIME LEFT";
    $("#objectiveValue").innerHTML = `${Math.ceil(game.timeLeft)}<i>S</i>`;
  } else if (game.mode === "challenge") {
    $("#objectiveLabel").textContent = "PASSES";
    $("#objectiveValue").innerHTML = `${game.passes}<i>/15</i>`;
  } else if (game.mode === "career") {
    $("#objectiveLabel").textContent = "MISSION PASSES";
    $("#objectiveValue").innerHTML = `${game.passes}<i>/${getCareerGoal().passes}</i>`;
  } else {
    $("#objectiveLabel").textContent = "OVERTAKES";
    $("#objectiveValue").textContent = String(game.passes);
  }
  updateRadar();
}

function updateRadar() {
  const playerLaneCenter = ((game.lane + 0.5) / 4) * 100;
  $("#radarPlayer").style.left = `${playerLaneCenter}%`;
  for (const car of traffic) {
    const z = car.mesh.position.z;
    car.marker.style.display = z > -62 && z < 22 ? "block" : "none";
    car.marker.style.left = `${THREE.MathUtils.clamp(((car.mesh.position.x + ROAD_WIDTH / 2) / ROAD_WIDTH) * 100, 8, 92)}%`;
    car.marker.style.top = `${THREE.MathUtils.clamp(((z + 58) / 80) * 100, 0, 100)}%`;
  }
}

function renderFrame(now) {
  const delta = Math.min((now - (frameTime || now)) / 1000, 0.05);
  frameTime = now;
  if (game.state === "running") updateRace(delta);
  updateAudio();

  if (game.state === "menu" || game.state === "paused" || game.state === "results") {
    if (playerCar && game.state === "menu") {
      playerCar.rotation.y = Math.sin(now * 0.00022) * 0.11;
      playerCar.userData.wheels.forEach((wheel) => { wheel.rotation.x += delta * 0.2; });
    }
  }

  updateCamera(delta, now);
  renderer.render(scene, camera);
}

function updateCamera(delta, now) {
  const x = playerCar ? playerCar.position.x : 0;
  let position;
  let target;
  if (game.state !== "running" && game.state !== "paused" && game.state !== "results") {
    const orbit = now * 0.00016;
    position = new THREE.Vector3(Math.sin(orbit) * 3.3, 5.4, 12 + Math.cos(orbit) * 1.5);
    target = new THREE.Vector3(0, 1.0, -3);
  } else if (game.cameraMode === 1) {
    position = new THREE.Vector3(x, 1.55, -0.1);
    target = new THREE.Vector3(x, 1.4, -42);
  } else if (game.cameraMode === 2) {
    position = new THREE.Vector3(x, 0.92, -2.05);
    target = new THREE.Vector3(x, 0.65, -44);
  } else if (game.cameraMode === 3) {
    const orbit = now * 0.00022;
    position = new THREE.Vector3(x + Math.sin(orbit) * 4.2, 4.1, 9.8 + Math.cos(orbit) * 2);
    target = new THREE.Vector3(x, 0.8, -13);
  } else {
    position = new THREE.Vector3(x * 0.55, 5.5, 11.5);
    target = new THREE.Vector3(x * 0.6, 0.8, -21);
  }
  const blend = 1 - Math.exp(-Math.max(delta, 0.001) * (game.state === "running" ? 4.4 : 2.2));
  camera.position.lerp(position, blend);
  camera.lookAt(target);
}

function setNitro(enabled) {
  game.isNitro = Boolean(enabled && game.state === "running" && game.nitro > 0);
  $("#nitroButton").classList.toggle("is-active", game.isNitro);
}

function startAudio() {
  if (audioContext) {
    audioContext.resume().catch((error) => console.warn("Audio could not resume:", error));
    return;
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    showToast("This browser does not support Web Audio.");
    return;
  }

  audioContext = new AudioContextClass();
  masterGain = audioContext.createGain();
  musicGain = audioContext.createGain();
  engineGain = audioContext.createGain();
  masterGain.gain.value = audioVolume * (soundEnabled ? 0.22 : 0);
  musicGain.gain.value = 0.28;
  engineGain.gain.value = 0.035;
  musicGain.connect(masterGain);
  engineGain.connect(masterGain);
  masterGain.connect(audioContext.destination);
  audioContext.resume().catch((error) => console.warn("Audio could not resume:", error));

  engineOscillator = audioContext.createOscillator();
  const filter = audioContext.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 260;
  engineOscillator.type = "sawtooth";
  engineOscillator.frequency.value = 72;
  engineOscillator.connect(filter);
  filter.connect(engineGain);
  engineOscillator.start();

  const melody = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23];
  musicTimer = window.setInterval(() => {
    if (!audioContext || audioContext.state !== "running" || !soundEnabled) return;
    const oscillator = audioContext.createOscillator();
    const envelope = audioContext.createGain();
    const time = audioContext.currentTime;
    oscillator.type = "triangle";
    oscillator.frequency.value = melody[musicStep % melody.length];
    envelope.gain.setValueAtTime(0.0001, time);
    envelope.gain.exponentialRampToValueAtTime(0.12, time + 0.04);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);
    oscillator.connect(envelope);
    envelope.connect(musicGain);
    oscillator.start(time);
    oscillator.stop(time + 0.34);
    musicStep += 1;
  }, 420);
}

function updateAudio() {
  if (!audioContext || !engineOscillator) return;
  const now = audioContext.currentTime;
  engineOscillator.frequency.setTargetAtTime(55 + game.speed * 1.65, now, 0.09);
  engineGain.gain.setTargetAtTime(game.state === "running" && soundEnabled ? (game.isNitro ? 0.08 : 0.035) : 0.008, now, 0.1);
}

function updateMasterVolume() {
  if (masterGain && audioContext) {
    masterGain.gain.setTargetAtTime(audioVolume * (soundEnabled ? 0.22 : 0), audioContext.currentTime, 0.05);
  }
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  $("#soundToggle").setAttribute("aria-pressed", String(!soundEnabled));
  $("#soundToggle").setAttribute("aria-label", soundEnabled ? "Mute sounds" : "Unmute sounds");
  $("#soundToggle").textContent = soundEnabled ? "♫" : "♪";
  updateMasterVolume();
  if (soundEnabled && game.state === "running") startAudio();
}

function playImpactSound() {
  if (!audioContext || !soundEnabled) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  oscillator.type = "triangle";
  oscillator.frequency.setValueAtTime(140, now);
  oscillator.frequency.exponentialRampToValueAtTime(42, now + 0.18);
  gain.gain.setValueAtTime(0.22, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(now);
  oscillator.stop(now + 0.21);
}

function playShiftSound() {
  if (!audioContext || !soundEnabled) return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  const now = audioContext.currentTime;
  oscillator.type = "square";
  oscillator.frequency.setValueAtTime(190, now);
  oscillator.frequency.exponentialRampToValueAtTime(360, now + 0.055);
  gain.gain.setValueAtTime(0.045, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
  oscillator.connect(gain);
  gain.connect(masterGain);
  oscillator.start(now);
  oscillator.stop(now + 0.09);
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("is-visible"), 1900);
}

function restoreProfile() {
  selectedVehicle = VEHICLES[profile.vehicle] ? profile.vehicle : "apex";
  if (!profile.unlockedCars.includes(selectedVehicle)) selectedVehicle = "apex";
  selectedPaint = profile.paint || VEHICLES[selectedVehicle].color;
  $("#garageCarSelect").value = selectedVehicle;
  $$(".paint-swatch").forEach((swatch) => swatch.classList.toggle("is-selected", swatch.dataset.paint === selectedPaint));
}

function getCareerGoal() {
  return {
    passes: 8 + Math.min(profile.careerMission, 12) * 2,
    distance: 800 + Math.min(profile.careerMission, 12) * 250
  };
}

function unlockSelectedVehicle() {
  const vehicle = VEHICLES[selectedVehicle];
  if (!vehicle || profile.unlockedCars.includes(selectedVehicle)) return;
  if (profile.coins < vehicle.cost) {
    showToast(`You need ${vehicle.cost - profile.coins} more coins for this ride.`);
    return;
  }
  profile.coins -= vehicle.cost;
  profile.unlockedCars.push(selectedVehicle);
  profile.vehicle = selectedVehicle;
  profile.paint = selectedPaint;
  saveProfile();
  updateProfileUi();
  updateVehicleUi();
  showToast(`${vehicle.name} unlocked and ready to drive.`);
}

boot();
