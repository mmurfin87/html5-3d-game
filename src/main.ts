import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const renderer = new THREE.WebGLRenderer({
  canvas: document.querySelector('canvas')!,
  antialias: true,
})
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x101829)
scene.fog = new THREE.Fog(0x101829, 6, 19)
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100)
camera.position.set(4, 3, 6)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.enablePan = false
controls.minDistance = 3
controls.maxDistance = 12
controls.maxPolarAngle = Math.PI / 2

const grid = new THREE.GridHelper(40, 40, 0x44769a, 0x294568)
grid.position.y = -1.5
const crystal = new THREE.Mesh(
  new THREE.OctahedronGeometry(1.2),
  new THREE.MeshStandardMaterial({ color: 0x49ebd3, flatShading: true }),
)
const sun = new THREE.DirectionalLight(0xfff4db, 3)
sun.position.set(4, 5, 2)
scene.add(grid, crystal, sun, new THREE.HemisphereLight(0xe8ffff, 0x715bff, 1.6))

function resize() {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(innerWidth, innerHeight)
}
window.addEventListener('resize', resize)
resize()

renderer.setAnimationLoop((time) => {
  crystal.rotation.y = time * 0.0005
  crystal.position.y = Math.sin(time * 0.002) * 0.12
  controls.update()
  renderer.render(scene, camera)
})
