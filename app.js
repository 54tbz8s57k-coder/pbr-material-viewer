import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const categories = new Map([
  ['metal', 'Metal'],
  ['dielectric', 'Dielectric'],
  ['water', 'Water'],
  ['ice_snow', 'Ice & snow'],
  ['subsurface', 'Subsurface'],
  ['skin', 'Skin'],
  ['hair', 'Hair'],
  ['diffuse', 'Diffuse'],
]);

const $ = (id) => document.getElementById(id);
const loader = new GLTFLoader();
const materialCache = new Map();
const formatNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 6 });
const status = $('preview-status');

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function hexColor([r, g, b]) {
  return '#' + new THREE.Color(r, g, b).getHexString(THREE.SRGBColorSpace);
}

function swatch(color) {
  const node = element('span', 'swatch');
  node.style.backgroundColor = color;
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function renderDetails(entry) {
  const { parameters, volume } = entry;
  const color = hexColor(parameters.base_color);
  const badge = element('span', entry.all_checks_pass ? 'badge pass' : 'badge',
    entry.all_checks_pass ? 'all checks pass' : 'see limitations');
  badge.title = 'Verification against the library’s fitting and held-out data';

  const values = element('dl', 'parameter-list');
  function addValue(label, ...content) {
    const row = element('div');
    const value = element('dd');
    value.append(...content);
    row.append(element('dt', null, label), value);
    values.append(row);
  }
  addValue('Base colour', swatch(color), color);
  addValue('IOR', formatNumber.format(parameters.ior));
  addValue('Roughness', formatNumber.format(parameters.roughness));
  addValue('Metalness', formatNumber.format(parameters.metalness));
  addValue('Transmission', formatNumber.format(parameters.transmission));
  if (volume) {
    addValue('Attenuation distance', `${formatNumber.format(volume.attenuationDistance)} m`);
    addValue('Sphere thickness', `${formatNumber.format(volume.thicknessFactor)} m`);
  }

  const sources = element('section', 'detail-section');
  const sourceList = element('ul');
  for (const source of entry.sources) {
    const item = element('li', null, source.text);
    if (source.urls.length) {
      const links = element('div', 'source-links');
      for (const url of source.urls) {
        const link = element('a', null, new URL(url).hostname);
        link.href = url;
        links.append(link);
      }
      item.append(links);
    }
    sourceList.append(item);
  }
  sources.append(element('h3', 'label', 'Sources'), sourceList);

  const limitations = element('section', 'detail-section');
  const limitationList = element('ul');
  limitationList.append(...entry.limitations.map((note) => element('li', null, note)));
  limitations.append(element('h3', 'label', 'Limitations'),
    entry.limitations.length ? limitationList : element('p', 'empty', 'None listed.'));

  const exportNotes = element('details', 'detail-section');
  const exportList = element('ul');
  exportList.append(...entry.gltf_limitations.map((note) => element('li', null, note)));
  exportNotes.append(element('summary', 'label', 'glTF export limitations'), exportList);

  $('material-details').replaceChildren(
    element('p', 'label', categories.get(entry.category)),
    element('h3', 'material-name', entry.name),
    badge, values, sources, limitations, exportNotes,
  );
}

function loadMaterial(id) {
  if (!materialCache.has(id)) {
    const request = loader.loadAsync(`./data/${id}.gltf`).then(({ scene }) => {
      let material;
      const unusedGeometry = new Set();
      scene.traverse((object) => {
        if (!object.isMesh) return;
        material ??= object.material;
        unusedGeometry.add(object.geometry);
      });
      for (const geometry of unusedGeometry) geometry.dispose();
      if (!material?.isMaterial) throw new Error(`No preview material in ${id}.gltf`);
      return { material, sphereThickness: material.thickness };
    }).catch((error) => {
      materialCache.delete(id);
      throw error;
    });
    materialCache.set(id, request);
  }
  return materialCache.get(id);
}

function makeGround() {
  const ground = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 1.55, 0.055, 96),
    new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.9 }),
  );
  ground.position.y = -0.029;

  // checkered top so refraction through glass, water and ice is visible
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const context = canvas.getContext('2d');
  const n = 16;
  const s = canvas.width / n;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      context.fillStyle = (x + y) % 2 ? '#3a3a3a' : '#6a6a6a';
      context.fillRect(x * s, y * s, s, s);
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(1.55, 96),
    new THREE.MeshStandardMaterial({ map, roughness: 0.9 }),
  );
  top.rotation.x = -Math.PI / 2;
  return [ground, top];
}

function createViewer() {
  const viewport = $('viewport');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x171718);
  // Khronos PBR Neutral keeps hues (ACES desaturated gold and copper)
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.domElement.setAttribute('aria-label', '3D material preview. Drag to orbit and pinch or scroll to zoom.');
  renderer.domElement.setAttribute('role', 'img');
  viewport.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 40);
  camera.position.set(3.25, 2.25, 4.4);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.92, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = Math.PI / 2;
  controls.minDistance = 3.25;
  controls.maxDistance = 9;
  controls.autoRotateSpeed = 1.1;
  controls.update();

  const room = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  pmrem.dispose();
  room.dispose();

  const sphere = new THREE.SphereGeometry(1, 112, 80);
  const geometries = {
    sphere: { geometry: sphere, thicknessScale: 1 },
    knot: { thicknessScale: 0.24 },
    cube: { thicknessScale: 0.8 },
  };
  const placeholder = new THREE.MeshStandardMaterial();
  const subject = new THREE.Mesh(sphere, placeholder);
  subject.visible = false;
  scene.add(subject, ...makeGround());
  const objectControl = $('preview-object');
  let selection;

  function updateSubject() {
    const shape = geometries[objectControl.value];
    if (!shape.geometry) {
      shape.geometry = objectControl.value === 'knot'
        ? new THREE.TorusKnotGeometry(0.76, 0.24, 192, 32)
        : new RoundedBoxGeometry(1.6, 1.6, 1.6, 6, 0.16);
    }
    shape.geometry.computeBoundingBox();
    subject.geometry = shape.geometry;
    subject.position.y = -shape.geometry.boundingBox.min.y + 0.01;
    if (selection?.material.transmission > 0) {
      // Volume thickness is in local units. Keep the sphere's source diameter.
      selection.material.thickness = selection.sphereThickness * shape.thicknessScale;
    }
    requestRender();
  }
  objectControl.addEventListener('change', updateSubject);

  let frame = 0;
  let previousTime = 0;
  function requestRender() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  function render(time) {
    frame = 0;
    const seconds = previousTime ? Math.min((time - previousTime) / 1000, 1 / 30) : 1 / 60;
    previousTime = time;
    controls.update(seconds);
    renderer.render(scene, camera);
    if (controls.autoRotate) requestRender();
  }
  controls.addEventListener('change', requestRender);

  const resize = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect;
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.fov = THREE.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17.5)) / Math.min(1, camera.aspect)),
    );
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    requestRender();
  });
  resize.observe(viewport);

  function applyControls() {
    const degrees = Number($('rotation').value);
    const ev = Number($('exposure').value);
    scene.environmentRotation.y = scene.backgroundRotation.y = THREE.MathUtils.degToRad(degrees);
    renderer.toneMappingExposure = 2 ** ev;
    scene.background = $('background').checked ? scene.environment : null;
    scene.backgroundBlurriness = 0.35;
    controls.autoRotate = $('auto-rotate').checked;
    $('rotation-value').value = `${degrees}°`;
    $('exposure-value').value = `${ev > 0 ? '+' : ''}${ev} EV`;
    requestRender();
  }
  document.querySelector('.controls').addEventListener('input', applyControls);
  applyControls();
  updateSubject();

  return {
    show(next) {
      selection = next;
      subject.visible = Boolean(next);
      if (next) {
        if (subject.material === placeholder) placeholder.dispose();
        subject.material = next.material;
      }
      updateSubject();
    },
  };
}

async function start() {
  const desktop = window.matchMedia('(min-width: 761px)');
  const inspector = $('inspector');
  inspector.open = desktop.matches;
  desktop.addEventListener('change', ({ matches }) => { inspector.open = matches; });

  const response = await fetch('./data/manifest.json');
  if (!response.ok) throw new Error(`Manifest HTTP ${response.status}`);
  const entries = await response.json();
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const list = $('material-list');
  const search = $('search');
  const buttons = new Map();
  let viewer;
  let selectedId;
  let version = 0;
  let failed = false;

  try {
    viewer = createViewer();
  } catch (error) {
    console.error(error);
    status.textContent = 'The 3D preview requires a browser with WebGL 2 enabled.';
  }

  function renderList() {
    const query = search.value.trim().toLowerCase();
    let count = 0;
    buttons.clear();
    const groups = [];
    for (const [category, label] of categories) {
      const matches = entries.filter((entry) => entry.category === category &&
        `${entry.name} ${entry.id} ${label}`.toLowerCase().includes(query));
      if (!matches.length) continue;
      const group = element('section', 'category-group');
      group.append(element('h3', 'label', label));
      for (const entry of matches) {
        const button = element('button', 'material-button');
        button.type = 'button';
        button.setAttribute('aria-pressed', String(entry.id === selectedId));
        button.append(swatch(hexColor(entry.parameters.base_color)), element('span', null, entry.name));
        button.addEventListener('click', () => {
          if (window.location.hash !== `#${entry.id}`) window.location.hash = entry.id;
          select(entry);
        });
        buttons.set(entry.id, button);
        group.append(button);
      }
      count += matches.length;
      groups.push(group);
    }
    $('material-count').textContent = query ? `${count} of ${entries.length}` : String(entries.length);
    list.replaceChildren(...(groups.length ? groups : [element('p', 'empty', 'No matching materials.')]));
  }

  async function select(entry) {
    if (entry.id === selectedId && !failed) return;
    const current = ++version;
    failed = false;
    buttons.get(selectedId)?.setAttribute('aria-pressed', 'false');
    selectedId = entry.id;
    buttons.get(selectedId)?.setAttribute('aria-pressed', 'true');
    renderDetails(entry);
    if (!viewer) return;
    viewer.show(null);
    status.hidden = false;
    status.textContent = `Loading ${entry.name}…`;
    try {
      const material = await loadMaterial(entry.id);
      if (current !== version) return;
      viewer.show(material);
      status.hidden = true;
    } catch (error) {
      if (current !== version) return;
      failed = true;
      status.textContent = 'This material could not load. Select it again to retry.';
      console.error(error);
    }
  }

  function selectHash() {
    const entry = byId.get(window.location.hash.slice(1)) ?? byId.get('gold') ?? entries[0];
    if (window.location.hash.slice(1) !== entry.id) history.replaceState(null, '', `#${entry.id}`);
    select(entry);
    const button = buttons.get(entry.id);
    if (!button) return;
    const item = button.getBoundingClientRect();
    const panel = list.getBoundingClientRect();
    if (item.top < panel.top || item.bottom > panel.bottom) {
      list.scrollTop += item.top - panel.top - 12;
    }
  }

  search.addEventListener('input', renderList);
  window.addEventListener('hashchange', selectHash);
  renderList();
  selectHash();
}

start().catch((error) => {
  status.textContent = 'The material library could not load. Reload the page to try again.';
  console.error(error);
});
