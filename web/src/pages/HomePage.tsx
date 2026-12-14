import { Link } from 'react-router-dom';

function HomePage() {
  return (
    <main className="home">
      <section className="hero">
        <p className="eyebrow">YOUR DASHBOARD</p>
        <h1>Everything you need,<strong>in one place.</strong></h1>
        <p className="hero-description">
          Manage your projects, monitor your data, and keep everything organized
          from a simple and powerful dashboard.
        </p>
        <div className="hero-actions">
          <Link className="btn btn-primary" to="/register">Get Started</Link>
          <Link className="sign-in-link" to="/login">Already have an account? Sign In -&gt;</Link>
        </div>
      </section>
      <section className="feature feature-main">
        <div className="feature-content">
          <p className="eyebrow">TRY IT OUT</p>
          <h2>Everything at a glance.</h2>
          <p>
            Get a clear overview of what&apos;s happening and access the
            information you need without digging through endless pages.
          </p>
          <Link className="text-link" to="/demo">Explore the dashboard -&gt;</Link>
        </div>
        <div className="product-preview single-preview">
          <img src="/img_0.png" alt="Dashboard preview" />
        </div>
      </section>
      <section className="feature feature-showcase">
        <div className="feature-content">
          <p className="eyebrow">SEE IT IN ACTION</p>
          <h2>Built to make things simpler.</h2>
          <p>
            A clean interface designed to give you the information you need,
            exactly when you need it.
          </p>
        </div>
        <div className="showcase">
          <div className="screenshots">
            <img className="product-image image-one" src="/img_1.png" alt="Dashboard screenshot" />
            <img className="product-image image-two" src="/img_2.png" alt="Dashboard screenshot" />
            <img className="product-image image-three" src="/img_3.png" alt="Dashboard screenshot" />
          </div>
        </div>
      </section>
      <section className="final-cta">
        <p className="eyebrow">READY?</p>
        <h2>Give it a try.</h2>
        <p>Start exploring your dashboard today.</p>
        <div className="actions">
          <Link className="btn btn-primary" to="/demo">Try it now — no account needed</Link>
          <Link className="btn btn-primary" to="/register">Get Started</Link>
        </div>
      </section>
    </main>
  );
}

export { HomePage };