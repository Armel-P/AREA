import { Link } from 'react-router-dom';

function HomePage() {
  return (
    <main className="home">
      <section className="hero">
        <p className="eyebrow">AREA WORKFLOWS</p>
        <h1>Connect your services.<strong>Build your workflow.</strong></h1>
        <p className="hero-description">
          Design visual flows that connect your services, pass data between
          steps, and automate the work you do every day.
        </p>
        <div className="hero-actions">
          <Link className="btn btn-primary" to="/register">Get Started</Link>
          <Link className="sign-in-link" to="/demo">Explore the workflow builder -&gt;</Link>
        </div>
      </section>
      <section className="feature feature-main">
        <div className="feature-content">
          <p className="eyebrow">DESIGN VISUALLY</p>
          <h2>Build flows with connected blocks.</h2>
          <p>
            Receive messages from a Discord channel, connect the trigger to a
            send-message reaction, then save and activate the workflow.
          </p>
          <Link className="text-link" to="/demo">Open the workflow builder -&gt;</Link>
        </div>
        <div className="home-workflow-preview" aria-label="Example workflow">
          <div className="home-preview-node">
            <span className="home-preview-icon">DC</span>
            <span><strong>Discord</strong><small>New message</small></span>
          </div>
          <span className="home-preview-connector" aria-hidden="true">→</span>
          <div className="home-preview-node home-preview-next">
            <span className="home-preview-icon">DC</span>
            <span><strong>Discord</strong><small>Send message</small></span>
          </div>
        </div>
      </section>
      <section className="feature feature-showcase">
        <div className="feature-content">
          <p className="eyebrow">START SMALL</p>
          <h2>A workflow canvas ready to grow.</h2>
          <p>
            Save a workflow to your account and activate it to run on the server.
            Discord triggers check for new messages about once per minute.
          </p>
        </div>
        <div className="workflow-step-list">
          <div><span>01</span><strong>Choose Discord</strong><small>Receive a channel message.</small></div>
          <div><span>02</span><strong>Add a reaction</strong><small>Send the message to a webhook.</small></div>
          <div><span>03</span><strong>Activate</strong><small>Keep the workflow running server-side.</small></div>
          </div>
      </section>
      <section className="final-cta">
        <p className="eyebrow">READY?</p>
        <h2>Start building a workflow.</h2>
        <p>Try the canvas or create an account to keep your work organized.</p>
        <div className="actions">
          <Link className="btn btn-primary" to="/demo">Try it now — no account needed</Link>
          <Link className="btn btn-primary" to="/register">Get Started</Link>
        </div>
      </section>
    </main>
  );
}

export { HomePage };