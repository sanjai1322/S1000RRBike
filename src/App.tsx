import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { Arrow, Logo, ModelName, StudioButton } from './Marks'
import { Sound } from './Sound'
import './App.css'

gsap.registerPlugin(ScrollTrigger, useGSAP)
const Studio = lazy(() => import('./Studio'))
const navigation = [
  ['overview', 'Overview'], ['highlights', 'Highlights'], ['studio', '3D Studio'],
  ['specifications', 'Specifications'], ['pricing', 'Pricing'],
]

const colours = [
  { id:'white', label:'Light White / M Motorsport' },
  { id:'black', label:'Black Storm Metallic' },
  { id:'red', label:'Racing Red' },
]

const highlights = [
  {
    image:'rr-detail', title:'Aerodynamics', alt:'Front fairing and winglet',
    heading:'Front winglets',
    body:'At 300 km/h, the winglets generate 23.1 kg of downforce. That extra load helps keep the front wheel planted as the rider accelerates out of a bend. Ducts in the front mudguard channel air to the brake calipers.',
  },
  {
    image:'rr-track', title:'Performance', alt:'BMW S 1000 RR cornering on track',
    heading:'BMW ShiftCam',
    body:'The 999 cc inline-four varies the timing and lift of the intake valves as engine speed changes. Peak torque of 113 Nm arrives at 11,000 rpm. The engine reaches its full 210 hp at 13,750 rpm.',
  },
  {
    image:'cockpit', title:'Rider technology', alt:'View across the handlebars to the digital instruments',
    heading:'The race display',
    body:'The TFT display remembers the last screen the rider used. Its Pure Ride view puts road speed front and centre, while three Core screens offer different views of track data. The shift light changes with engine temperature.',
  },
]

function TestRide() {
  return <a className="ride" href="https://www.bmw-motorrad.in/en/testride-s1000rr-new.html?country=IN" target="_blank" rel="noreferrer">
    Book a test ride <Arrow angle={-45}/>
  </a>
}

const photos = [
  ['front', 'White S 1000 RR in M Motorsport colours, seen from the front left'],
  ['rear', 'The raised tail and the exhaust seen from the rear right'],
  ['track', 'Rider leaning into a bend on the S 1000 RR at dusk'],
]

const specifications = [
  { title: 'Engine', data: [
    ['Type', 'Inline four with BMW ShiftCam'],
    ['Displacement', '999 cc'],
    ['Bore × stroke', '80 × 49.7 mm'],
    ['Compression ratio', '13.3 ∶ 1'],
  ] },
  { title: 'Performance', data: [
    ['Peak power', '210 hp at 13,750 rpm'],
    ['Peak torque', '113 Nm at 11,000 rpm'],
    ['0–100 km/h', '3.21 s'],
    ['Top speed', '303 km/h'],
  ] },
  { title: 'Chassis & transmission', data: [
    ['Frame', 'Cast aluminium bridge frame'],
    ['Front suspension', '45 mm inverted fork'],
    ['Rear suspension', 'Full Floater Pro'],
    ['Transmission', '6-speed, chain drive'],
  ] },
  { title: 'Dimensions & weight', data: [
    ['Wheelbase', '1,457 mm'],
    ['Seat height', '832 mm'],
    ['Kerb weight', '197 kg'],
    ['Fuel capacity', '16.5 L'],
  ] },
]

function Header() {
  const [active, setActive] = useState(0)
  const [compact, setCompact] = useState(false)
  const [menu, setMenu] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const sections = Array.from(document.querySelectorAll('main > section'))
    function update() {
      setCompact(window.scrollY > 45)
      const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      setActive(atEnd ? sections.length - 1 : Math.max(0, sections.findLastIndex(s => s.getBoundingClientRect().top <= innerHeight * 0.38)))
    }
    update()
    window.addEventListener('scroll', update, {passive:true})
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  useEffect(() => {
    if (!menu) return
    const close = (event:PointerEvent) => {
      if (!(event.target as Element).closest('header')) setMenu(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [menu])
  return <header className={(compact ? 'compact ' : '') + (menu ? 'menu-open' : '')}
    onKeyDown={event => {
      if (event.key === 'Escape' && menu) {
        setMenu(false)
        toggle.current?.focus()
      }
    }}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setMenu(false) }}
    onClick={event => { if ((event.target as HTMLElement).closest('a')) setMenu(false) }}>
    <Logo/>
    <TestRide/>
    <button ref={toggle} className="menu" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} aria-controls="navigation" onClick={() => setMenu(!menu)}>
      <i/><i/>
    </button>
    <nav aria-label="Model navigation" id="navigation">
      {navigation.map(([id, name], index) =>
        <a key={name} href={'#'+id} aria-current={index === active ? 'location' : undefined}>{name}</a>)}
    </nav>
  </header>
}

type Colour = typeof colours[number]

function Hero({paint, onPaint}: {paint:Colour, onPaint:(colour:Colour)=>void}) {
  const imageDialog = useRef<HTMLDialogElement>(null)
  return <section className="hero" id="overview" aria-label="Model overview">
    <div className="intro">
      <p className="eyebrow"><span className="stripes" aria-hidden="true"/>BMW Motorrad Sport</p>
      <ModelName/>
      <p className="lede">A 210 hp inline-four, race-bred aerodynamics and the precision of BMW ShiftCam.</p>
    </div>
    <button className="product" aria-label="Enlarge motorcycle image" onClick={()=>imageDialog.current?.showModal()}>
      {colours.map(c=><img key={c.id} src={'/images/'+c.id+'.webp'} width="1536" height="1024"
        fetchPriority={c.id==='white' ? 'high' : 'low'} alt={'BMW S 1000 RR in '+c.label}
        aria-hidden={paint!==c} className={paint===c ? 'selected' : ''}/>)}
      <span className="expand"><svg width="20" height="20" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" fill="none" aria-hidden="true">
        <path d="M3 9V3h6m6 0h6v6m0 6v6h-6M9 21H3v-6"/>
      </svg></span>
    </button>
    <div className="options">
      <a href="#pricing" className="from-price">From <strong>₹23,75,000</strong><span>Ex-showroom, India</span></a>
      <div className="colours" role="group" aria-label="Preview a colour">
        {colours.map(c=><button key={c.id} className={c.id} aria-pressed={paint===c}
          aria-label={c.label} title={c.label} onClick={()=>onPaint(c)}><i/></button>)}
        <span aria-live="polite">{paint.label}</span>
      </div>
      <div className="actions">
        <StudioButton/>
        <a href="#specifications" className="text-link">View specs <Arrow angle={90}/></a>
      </div>
    </div>
    <dialog className="enlarged" ref={imageDialog} aria-label={paint.label} onClick={()=>imageDialog.current?.close()}>
      <button className="close" aria-label="Close enlarged image">×</button>
      <img src={'/images/'+paint.id+'.webp'} alt={'S 1000 RR in '+paint.label}/>
    </dialog>
  </section>
}

function Highlights() {
  const detail = useRef<HTMLDialogElement>(null)
  const [selected,setSelected] = useState(highlights[0])
  return <section id="highlights" className="section">
    <div className="section-head">
      <h2>Model highlights</h2>
      <a className="text-link" href="#specifications">All specifications <Arrow angle={90}/></a>
    </div>
    <div className="features">
      {highlights.map(item=><button className={'feature '+item.image} key={item.image}
        onClick={()=>{ setSelected(item); detail.current?.showModal() }} aria-haspopup="dialog">
        <img src={'/images/'+item.image+'.webp'} alt=""/>
        <span>{item.title}</span><i aria-hidden="true">+</i>
      </button>)}
    </div>
    <dialog ref={detail} className="feature-detail" aria-labelledby="feature-heading"
      onClick={e=>{if(e.target===detail.current) detail.current?.close()}}>
      <button className="close" aria-label="Close detail" onClick={()=>detail.current?.close()}>×</button>
      <img src={'/images/'+selected.image+'.webp'} alt={selected.alt}/>
      <div>
        <p className="eyebrow">{selected.title}</p>
        <h3 id="feature-heading">{selected.heading}</h3>
        <p>{selected.body}</p>
      </div>
    </dialog>
  </section>
}

function StillViewer() {
  const [index, setIndex] = useState(1)
  const [name, description] = photos[index]
  return <div className="fallback">
    <img src={'/images/rr-'+name+'.webp'} alt={description}/>
    <p>3D is unavailable. Explore the gallery instead.</p>
    <div className="still-actions">
      {['Front','Rear','Track'].map((angle,i) =>
        <button key={angle} aria-pressed={index===i} onClick={()=>setIndex(i)}>{angle}</button>)}
    </div>
  </div>
}

class ViewerBoundary extends Component<{ children:ReactNode }, {failed:boolean}> {
  state = { failed:false }
  static getDerivedStateFromError() { return {failed:true} }
  render() { return this.state.failed ? <StillViewer/> : this.props.children }
}

// WebGL initialization can fail asynchronously, outside the React boundary.
// Probe on first request, before importing the scene or fetching either model.
let hasWebGL: boolean | undefined
function supports3D() {
  if (hasWebGL !== undefined) return hasWebGL
  const gl = document.createElement('canvas').getContext('webgl2')
  hasWebGL = Boolean(gl)
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return hasWebGL
}

function InlineStudio({paint}:{paint:Colour}) {
  const section = useRef<HTMLElement>(null)
  const [mode, setMode] = useState<'pending'|'model'|'gallery'>('pending')
  useEffect(()=>{
    const observer = new IntersectionObserver(([entry])=>{
      if (entry.isIntersecting) {
        observer.disconnect()
        setMode(supports3D() ? 'model':'gallery')
      }
    }, {rootMargin:'160px'})
    observer.observe(section.current!)
    return ()=>observer.disconnect()
  },[])
  const pending = <p className="loading" role="status">Preparing the 3D model…</p>
  return <section id="studio" ref={section} className="section">
    <div className="section-head">
      <h2>3D studio</h2><Sound/>
    </div>
    <div className="stage">
      {mode==='pending' ? pending : mode==='gallery' ? <StillViewer/> :
        <ViewerBoundary><Suspense fallback={pending}><Studio key={paint.id} paint={paint.id}/></Suspense></ViewerBoundary>}
    </div>
  </section>
}

function Specifications() {
  return <section id="specifications" className="section">
    <div className="section-head">
      <h2>Technical specifications</h2>
      <a className="text-link" href="https://www.bmw-motorrad.in/en/models/sport/s1000rr/technicaldata.html" target="_blank" rel="noreferrer">BMW data sheet <Arrow angle={-45}/></a>
    </div>
    <div className="specs">
      <div className="data">
        {specifications.map(({title, data}, i) => <details key={title} open={i===0}>
          <summary>{title}</summary>
          <dl>{data.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        </details>)}
      </div>
      <img loading="lazy" src="/images/rr-rear.webp" alt="Rear view of the S 1000 RR"/>
    </div>
  </section>
}

const priceList = [
  ['Standard', '23,75,000'], ['Standard + Style Sport', '24,40,000'],
  ['Pro','26,50,000'], ['Pro + Style Sport','27,15,000'], ['M Sport','30,85,000']
]

function Pricing() {
  return <section id="pricing" className="section">
    <div>
      <h2>Variants & pricing</h2>
      <p>Ex-showroom prices in India from 26 November 2026. Registration, insurance and local taxes are extra.</p>
      <TestRide/>
    </div>
    <div>
      <dl>{priceList.map(([name, price])=><div key={name}><dt>{name}</dt><dd>₹{price}</dd></div>)}</dl>
      <a className="text-link" href="https://www.bmw-motorrad.in/content/dam/bmwmotorradnsc/marketIN/common/multiimages/new-updated-nov-pricelist.pdf" target="_blank" rel="noreferrer">BMW India price list (PDF) <Arrow angle={-45}/></a>
    </div>
  </section>
}

export default function App() {
  const [paint, setPaint] = useState(colours[0])
  useGSAP(() => {
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from('.product', { x:35, duration:1, ease:'power3.out', clearProps:'transform' })
      gsap.from('.intro > *, .options > *', { y:15, opacity:0, stagger:0.05, duration:0.55, ease:'power3.out' })
      gsap.from('.feature', { y:22, stagger:0.08, duration:0.75, ease:'power3.out',
        scrollTrigger:{ trigger:'.features', start:'top 96%', once:true } })
    })
    return () => media.revert()
  })
  return <>
    <Header/>
    <main>
      <Hero paint={paint} onPaint={setPaint}/>
      <Highlights/>
      <InlineStudio paint={paint}/>
      <Specifications/>
      <Pricing/>
    </main>
    <footer>
      <Logo/>
      <p>Independent design study. Illustrations and 3D finishes may differ from production models.<br/>BMW and S 1000 RR are trademarks of BMW AG.</p>
      <a href="#overview" className="text-link">Back to top <Arrow angle={-90}/></a>
    </footer>
  </>
}
