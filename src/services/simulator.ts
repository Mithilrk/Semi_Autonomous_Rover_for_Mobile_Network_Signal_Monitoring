import { TelemetryData, RoverDirection } from '../types';

export class RoverSimulator {
  private lat: number = 19.07609;
  private lon: number = 72.877426;
  private heading: number = 45; // degrees
  private currentCommand: RoverDirection = 'S';
  private roverStatus: string = 'STOPPED';
  private speed: number = 0; // m/s
  private satCount: number = 9;
  private tempBase: number = 31.5;
  private rsrpBase: number = -85;
  private rsrqBase: number = -9.5;
  private csqBase: number = 24;

  public setCommand(cmd: RoverDirection): void {
    this.currentCommand = cmd;
    switch (cmd) {
      case 'F':
        this.roverStatus = 'FORWARD';
        this.speed = 1.2; // approx 1.2 m/s
        break;
      case 'B':
        this.roverStatus = 'BACKWARD';
        this.speed = -0.9;
        break;
      case 'L':
        this.roverStatus = 'LEFT';
        this.speed = 0.4;
        this.heading = (this.heading - 15 + 360) % 360;
        break;
      case 'R':
        this.roverStatus = 'RIGHT';
        this.speed = 0.4;
        this.heading = (this.heading + 15) % 360;
        break;
      case 'S':
      default:
        this.roverStatus = 'STOPPED';
        this.speed = 0;
        break;
    }
  }

  public getStatus(): string {
    return this.roverStatus;
  }

  public getCommand(): RoverDirection {
    return this.currentCommand;
  }

  public step(dtSeconds: number = 1.0): TelemetryData {
    // Update heading and position if moving
    if (this.currentCommand === 'L') {
      this.heading = (this.heading - 12 * dtSeconds + 360) % 360;
    } else if (this.currentCommand === 'R') {
      this.heading = (this.heading + 12 * dtSeconds) % 360;
    }

    if (this.speed !== 0) {
      const headingRad = (this.heading * Math.PI) / 180;
      // 1 deg latitude ≈ 111,000 meters
      const dLat = (this.speed * Math.cos(headingRad) * dtSeconds) / 111000;
      // 1 deg longitude ≈ 111,000 * cos(lat) meters
      const dLon =
        (this.speed * Math.sin(headingRad) * dtSeconds) /
        (111000 * Math.cos((this.lat * Math.PI) / 180));

      this.lat += dLat;
      this.lon += dLon;
    }

    // Vibration / IMU calculation
    const isMoving = this.speed !== 0;
    const motorVibe = isMoving ? (Math.random() - 0.5) * 0.15 : (Math.random() - 0.5) * 0.02;

    let ax = motorVibe;
    let ay = motorVibe;
    let az = 0.98 + motorVibe; // 1g gravity vector pointing downward

    if (this.currentCommand === 'F') {
      ax += 0.08 + (Math.random() - 0.5) * 0.04;
    } else if (this.currentCommand === 'B') {
      ax -= 0.07 + (Math.random() - 0.5) * 0.04;
    }

    let gx = (Math.random() - 0.5) * 0.4;
    let gy = (Math.random() - 0.5) * 0.4;
    let gz = (Math.random() - 0.5) * 0.3;

    if (this.currentCommand === 'L') {
      gz = -12.0 + (Math.random() - 0.5) * 1.5;
    } else if (this.currentCommand === 'R') {
      gz = 12.0 + (Math.random() - 0.5) * 1.5;
    }

    // Temperature drift with motor run
    if (isMoving) {
      this.tempBase = Math.min(39.0, this.tempBase + 0.02 * dtSeconds);
    } else {
      this.tempBase = Math.max(30.0, this.tempBase - 0.01 * dtSeconds);
    }

    // LTE signal realistic variations
    const rsrpNoise = (Math.random() - 0.5) * 2.5;
    const rsrqNoise = (Math.random() - 0.5) * 1.0;
    const currentRsrp = Math.round((this.rsrpBase + rsrpNoise) * 10) / 10;
    const currentRsrq = Math.round((this.rsrqBase + rsrqNoise) * 10) / 10;

    return {
      lat: Number(this.lat.toFixed(6)),
      lon: Number(this.lon.toFixed(6)),
      sat: this.satCount,
      network: 'LTE',
      registration: 'HOME',
      mccmnc: '40445',
      cell_hex: '2E4B',
      cell_id: '2885471',
      band: 'EUTRAN-BAND 3',
      earfcn: '1300',
      csq: Math.max(12, Math.min(31, Math.round(this.csqBase + (Math.random() - 0.5) * 2))),
      rsrp: currentRsrp,
      rsrq: currentRsrq,
      ax: Number(ax.toFixed(3)),
      ay: Number(ay.toFixed(3)),
      az: Number(az.toFixed(3)),
      gx: Number(gx.toFixed(2)),
      gy: Number(gy.toFixed(2)),
      gz: Number(gz.toFixed(2)),
      temperature: Number((this.tempBase + (Math.random() - 0.5) * 0.2).toFixed(1)),
      rover: this.roverStatus,
      command: this.currentCommand,
    };
  }
}
