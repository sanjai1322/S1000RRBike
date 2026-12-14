export function Arrow({ angle = 0 }: { angle?: number }) {
  return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" style={{transform:'rotate('+angle+'deg)'}} fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M2 12h19m-8-8 8 8-8 8" />
  </svg>
}

export function Logo() {
  return <a href="#overview" className="logo" aria-label="BMW Motorrad home">
    <img src="/roundel.svg" width="50" height="50" alt=""/>
    <span>BMW<br/>Motorrad</span>
  </a>
}

export function StudioButton() {
  return <a className="studio-button" href="#studio">
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round">
      <path d="m12 1 9.5 5.5v11L12 23l-9.5-5.5v-11zM2.5 6.5 12 12l9.5-5.5M12 12v11"/>
    </svg>
    Explore in 3D
  </a>
}

export function ModelName() {
  return <h1 aria-label="S 1000 RR">
    <span className="s1000" aria-hidden="true">S 1000</span>
    <svg className="rr" aria-hidden="true" viewBox="0 0 320 100" fill="currentColor">
      {[0,144].map(offset => <path key={offset} transform={'translate('+offset+' 0)'} d="M0 100 29 38h91l6-13H35L47 0h109q22 0 12 21l-13 28q-6 13-22 13h-24l34 38H90L59 62h-3l-18 38Z"/>)}
    </svg>
  </h1>
}
