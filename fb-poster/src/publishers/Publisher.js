/**
 * Abstract Publisher interface (Section 3 Architecture Recommendation)
 * allowing seamless swap between PuppeteerPublisher and GraphApiPublisher.
 */
export class Publisher {
  constructor(config) {
    this.config = config;
  }

  async publish(_job, _ctx) {
    throw new Error("Publisher.publish() must be implemented by subclass.");
  }
}
