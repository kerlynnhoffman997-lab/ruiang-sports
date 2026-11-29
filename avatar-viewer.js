const avatarViewer = (() => {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const assetRoot = new URL('assets/models/',document.baseURI);
  let runtime;
  let viewer;
  let mountPoint;
  let request;
  let active;
  let goal = 0;
  let frame = 0;
  let unavailable = false;

  function draw() {
    frame = 0;
    if (mountPoint?.dataset.avatarState !== 'ready' || !viewer || viewer.lost) return;
    const {renderer,scene,camera,turntable} = viewer;
    const delta = Math.atan2(Math.sin(goal-turntable.rotation.y),Math.cos(goal-turntable.rotation.y));
    const moving = !motion.matches && Math.abs(delta) > .005;
    turntable.rotation.y = moving ? turntable.rotation.y+delta*.24 : goal;
    renderer.render(scene,camera);
    if (moving) frame = requestAnimationFrame(draw);
  }

  function redraw() {
    if (!frame) frame = requestAnimationFrame(draw);
  }

  function fit() {
    if (!mountPoint || !active || !viewer || viewer.lost) return;
    const {renderer,camera} = viewer;
    const width = mountPoint.clientWidth;
    const height = mountPoint.clientHeight;
    if (!width || !height) return;
    if (width !== viewer.width || height !== viewer.height) {
      renderer.setSize(width,height,false);
      Object.assign(viewer,{width,height});
    }
    const aspect = width/height;
    const halfHeight = Math.max(1.13,active.diameter*1.13/aspect)/2;
    Object.assign(camera,{left:-halfHeight*aspect,right:halfHeight*aspect,top:halfHeight,bottom:-halfHeight});
    camera.updateProjectionMatrix();
    redraw();
  }

  function showModel() {
    if (!mountPoint || !active || !viewer || viewer.lost || active.id !== mountPoint.dataset.outfit) return;
    mountPoint.querySelector('.sprite-mover').append(viewer.renderer.domElement);
    mountPoint.dataset.avatarState = 'ready';
    viewer.turntable.rotation.y = goal;
    viewer.resize?.observe(mountPoint);
    fit();
  }

  function createViewer({THREE,GLTFLoader}) {
    const canvas = document.createElement('canvas');
    const settings = {alpha:true,antialias:true,powerPreference:'low-power'};
    const context = canvas.getContext('webgl2',settings);
    if (!context) {
      unavailable = true;
      return null;
    }
    canvas.className = 'avatar-model';
    canvas.setAttribute('aria-hidden','true');
    const renderer = new THREE.WebGLRenderer({canvas,context,...settings});
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const turntable = new THREE.Group();
    const camera = new THREE.OrthographicCamera(-1,1,1,-1,.1,10);
    camera.position.set(0,.038,3);
    camera.lookAt(0,0,0);
    const sky = new THREE.HemisphereLight(0xfffaf4,0xe1e7f5,2.05);
    const key = new THREE.DirectionalLight(0xfff8f2,1.25);
    key.position.set(-2,3,4);
    const fill = new THREE.DirectionalLight(0xe9f1ff,.65);
    fill.position.set(2,2,-3);
    scene.add(turntable,sky,key,fill);
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    if (!resize) window.addEventListener('resize',fit);
    canvas.addEventListener('webglcontextlost',event => {
      event.preventDefault();
      viewer.lost = true;
      if (mountPoint) mountPoint.dataset.avatarState = 'image';
    });
    canvas.addEventListener('webglcontextrestored',() => {
      viewer.lost = false;
      showModel();
    });
    return {THREE,renderer,scene,turntable,camera,resize,loader:new GLTFLoader()};
  }

  function dispose(model) {
    if (!model) return;
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    model.traverse(mesh => {
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      for (const material of [].concat(mesh.material)) {
        materials.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) textures.add(value);
      }
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    const images = new Set();
    textures.forEach(texture => { images.add(texture.image); texture.dispose(); });
    images.forEach(image => image?.close?.());
  }

  async function loadModel(current) {
    try {
      runtime ??= import('./assets/vendor/three-runtime.js').catch(error => { runtime = null; throw error; });
      await runtime;
      if (request !== current) return;
      viewer ??= createViewer(window.Ruiang3DEngine);
      if (!viewer) return;
      const file = current.id === 'sport' ? 'ruiang.glb' : `ruiang-${current.id}.glb`;
      const url = new URL(file,assetRoot);
      const response = await fetch(url,{signal:current.controller.signal});
      if (!response.ok) throw new Error('Unable to load character model');
      const gltf = await viewer.loader.parseAsync(await response.arrayBuffer(),assetRoot.href);
      const model = gltf.scene;
      if (request !== current) {
        dispose(model);
        return;
      }
      const {THREE,turntable} = viewer;
      const bounds = new THREE.Box3().setFromObject(model);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      if (!size.y) {
        dispose(model);
        return;
      }
      const orientation = new THREE.Group();
      model.position.sub(center);
      orientation.rotation.y = -Math.PI/2;
      orientation.scale.setScalar(1/size.y);
      orientation.add(model);
      turntable.clear();
      turntable.add(orientation);
      dispose(active?.model);
      active = {id:current.id,model,diameter:Math.hypot(size.x,size.z)/size.y};
      showModel();
    } catch {
      // Keep the rendered outfit angles usable when the interactive model is unavailable.
    } finally {
      if (request === current) {
        request = null;
        if (mountPoint.dataset.avatarState !== 'ready') mountPoint.dataset.avatarState = 'image';
      }
    }
  }

  function mount(node, angle = 0) {
    if (mountPoint && mountPoint !== node) viewer?.resize?.unobserve(mountPoint);
    mountPoint = node;
    goal = angle*Math.PI/180;
    const id = node?.dataset.outfit;
    if (request && request.id !== id) {
      request.controller.abort();
      request = null;
    }
    if (!node || unavailable || location.protocol === 'file:') return;
    if (active?.id === id) {
      showModel();
      return;
    }
    node.dataset.avatarState = 'loading';
    if (!request) {
      request = {id,controller:new AbortController()};
      loadModel(request);
    }
  }

  function turn(node, angle) {
    if (node !== mountPoint) return;
    goal = angle*Math.PI/180;
    if (viewer && node.classList.contains('dragging')) viewer.turntable.rotation.y = goal;
    redraw();
  }

  return {mount,turn};
})();
