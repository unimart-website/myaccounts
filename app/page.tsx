import Link from 'next/link'

export default function HomePage() {
  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link href="/" className="brand">Rising Ledger</Link>
          <nav className="nav">
            <Link href="/login">Log in</Link>
            <Link href="/register" className="btn btn-primary">Create account</Link>
          </nav>
        </div>
      </header>
      <main className="container">
        <section className="hero">
          <h1>Books that fit the way your business actually works.</h1>
          <p>
            Pick your business type, from a cotton mill to a corner pharmacy, and get
            an accounting system built for it. Double-entry books, branches, team roles
            and reports, all in one account.
          </p>
          <div className="hero-actions">
            <Link href="/register" className="btn btn-primary">Create free account</Link>
            <Link href="/login" className="btn">Log in</Link>
          </div>
        </section>
      </main>
    </>
  )
}
