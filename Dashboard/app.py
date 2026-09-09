import streamlit as st
import socket
import json
import time
from datetime import datetime

import pandas as pd
import plotly.graph_objects as go


# ============================================================
# PAGE CONFIG
# ============================================================

st.set_page_config(
    page_title="Mobile Network Rover",
    page_icon="🚙",
    layout="wide"
)


# ============================================================
# CONFIGURATION
# ============================================================

ESP32_IP = "192.168.4.1"
ESP32_PORT = 5000


# ============================================================
# SESSION STATE
# ============================================================

if "sock" not in st.session_state:
    st.session_state.sock = None

if "buffer" not in st.session_state:
    st.session_state.buffer = ""

if "data" not in st.session_state:
    st.session_state.data = None

if "history" not in st.session_state:
    st.session_state.history = []


# ============================================================
# CONNECT TO ESP32
# ============================================================

def connect_to_esp32():

    try:

        sock = socket.socket(
            socket.AF_INET,
            socket.SOCK_STREAM
        )

        sock.settimeout(2)

        sock.connect(
            (
                ESP32_IP,
                ESP32_PORT
            )
        )

        sock.settimeout(0.5)

        return sock

    except Exception as e:

        return None


# ============================================================
# RECEIVE DATA
# ============================================================

def receive_data():

    sock = st.session_state.sock

    if sock is None:
        return None

    try:

        while True:

            try:

                chunk = sock.recv(4096)

                if not chunk:
                    return None

                st.session_state.buffer += (
                    chunk.decode(
                        "utf-8",
                        errors="ignore"
                    )
                )

            except socket.timeout:

                break

        # ----------------------------------------------------
        # Find complete JSON lines
        # ----------------------------------------------------

        if "\n" not in st.session_state.buffer:
            return None

        lines = (
            st.session_state.buffer
            .split("\n")
        )

        st.session_state.buffer = lines[-1]

        latest = None

        for line in lines[:-1]:

            line = line.strip()

            if not line:
                continue

            try:

                latest = json.loads(
                    line
                )

            except json.JSONDecodeError:

                continue

        return latest

    except Exception:

        return None


# ============================================================
# ADD DATA TO HISTORY
# ============================================================

def add_to_history(data):

    if data is None:
        return

    timestamp = datetime.now()

    row = {
        "time": timestamp,
        "rsrp": data.get(
            "rsrp",
            None
        ),
        "rsrq": data.get(
            "rsrq",
            None
        ),
        "csq": data.get(
            "csq",
            None
        ),
        "lat": data.get(
            "lat",
            None
        ),
        "lon": data.get(
            "lon",
            None
        )
    }

    st.session_state.history.append(
        row
    )

    # Keep last 100 readings

    if len(
        st.session_state.history
    ) > 100:

        st.session_state.history = (
            st.session_state.history[-100:]
        )


# ============================================================
# HEADER
# ============================================================

st.title(
    "🚙 Mobile Network Monitoring Rover"
)

st.caption(
    "ESP32 → Wi-Fi → Laptop"
)


# ============================================================
# SIDEBAR
# ============================================================

st.sidebar.header(
    "Connection"
)

st.sidebar.write(
    f"ESP32 IP: `{ESP32_IP}`"
)

st.sidebar.write(
    f"TCP Port: `{ESP32_PORT}`"
)


# ============================================================
# CONNECT BUTTON
# ============================================================

if st.session_state.sock is None:

    if st.sidebar.button(
        "Connect to Rover"
    ):

        sock = connect_to_esp32()

        if sock is not None:

            st.session_state.sock = sock

            st.sidebar.success(
                "Connected!"
            )

            st.rerun()

        else:

            st.sidebar.error(
                "Connection failed"
            )


else:

    st.sidebar.success(
        "ESP32 Connected"
    )

    if st.sidebar.button(
        "Disconnect"
    ):

        try:

            st.session_state.sock.close()

        except Exception:

            pass

        st.session_state.sock = None

        st.rerun()


# ============================================================
# RECEIVE LATEST DATA
# ============================================================

new_data = receive_data()


if new_data is not None:

    st.session_state.data = new_data

    add_to_history(
        new_data
    )


data = st.session_state.data


# ============================================================
# NO DATA
# ============================================================

if data is None:

    st.info(
        "Waiting for data from ESP32..."
    )

    st.markdown(
        """
### Connection steps

1. Power the rover.
2. Wait for `ROVER_ESP32` Wi-Fi.
3. Connect your laptop to `ROVER_ESP32`.
4. Password: `rover123`
5. Click **Connect to Rover**.
6. The ESP32 will send sensor data every 5 seconds.
        """
    )

    time.sleep(1)

    st.rerun()


# ============================================================
# DATA VALUES
# ============================================================

network = data.get(
    "network",
    "--"
)

registration = data.get(
    "registration",
    "--"
)

csq = data.get(
    "csq",
    -1
)

rsrp = data.get(
    "rsrp",
    0
)

rsrq = data.get(
    "rsrq",
    0
)

lat = data.get(
    "lat",
    None
)

lon = data.get(
    "lon",
    None
)

sat = data.get(
    "sat",
    0
)


# ============================================================
# TOP STATUS
# ============================================================

st.subheader(
    "📡 Network Status"
)

col1, col2, col3, col4 = st.columns(4)


with col1:

    st.metric(
        "Network",
        network
    )


with col2:

    st.metric(
        "Registration",
        registration
    )


with col3:

    st.metric(
        "CSQ",
        csq
    )


with col4:

    st.metric(
        "RSRP",
        f"{rsrp} dBm"
    )


# ============================================================
# RSRQ
# ============================================================

col1, col2, col3, col4 = st.columns(4)


with col1:

    st.metric(
        "RSRQ",
        f"{rsrq} dB"
    )


with col2:

    st.metric(
        "MCC/MNC",
        data.get(
            "mccmnc",
            "--"
        )
    )


with col3:

    st.metric(
        "Cell ID",
        data.get(
            "cell_id",
            "--"
        )
    )


with col4:

    st.metric(
        "Band",
        data.get(
            "band",
            "--"
        )
    )


# ============================================================
# GPS
# ============================================================

st.subheader(
    "📍 GPS"
)

gps1, gps2, gps3 = st.columns(3)


with gps1:

    if lat is not None:

        st.metric(
            "Latitude",
            f"{lat:.6f}"
        )

    else:

        st.metric(
            "Latitude",
            "NO FIX"
        )


with gps2:

    if lon is not None:

        st.metric(
            "Longitude",
            f"{lon:.6f}"
        )

    else:

        st.metric(
            "Longitude",
            "NO FIX"
        )


with gps3:

    st.metric(
        "Satellites",
        sat
    )


# ============================================================
# MPU6050
# ============================================================

st.subheader(
    "🧭 MPU6050"
)

mpu1, mpu2, mpu3 = st.columns(3)


with mpu1:

    st.write(
        "### Acceleration"
    )

    st.write(
        f"X: {data.get('ax', 0):.3f} g"
    )

    st.write(
        f"Y: {data.get('ay', 0):.3f} g"
    )

    st.write(
        f"Z: {data.get('az', 0):.3f} g"
    )


with mpu2:

    st.write(
        "### Angular Velocity"
    )

    st.write(
        f"X: {data.get('gx', 0):.2f} °/s"
    )

    st.write(
        f"Y: {data.get('gy', 0):.2f} °/s"
    )

    st.write(
        f"Z: {data.get('gz', 0):.2f} °/s"
    )


with mpu3:

    st.write(
        "### Temperature"
    )

    st.metric(
        "MPU Temperature",
        f"{data.get('temperature', 0):.1f} °C"
    )


# ============================================================
# SIGNAL HISTORY
# ============================================================

st.subheader(
    "📈 Signal Strength History"
)

if len(
    st.session_state.history
) > 0:

    df = pd.DataFrame(
        st.session_state.history
    )

    fig = go.Figure()

    fig.add_trace(
        go.Scatter(
            x=df["time"],
            y=df["rsrp"],
            mode="lines+markers",
            name="RSRP"
        )
    )

    fig.update_layout(
        xaxis_title="Time",
        yaxis_title="RSRP (dBm)",
        height=400
    )

    st.plotly_chart(
        fig,
        use_container_width=True
    )


# ============================================================
# RSRQ GRAPH
# ============================================================

st.subheader(
    "📊 RSRQ History"
)

if len(
    st.session_state.history
) > 0:

    df = pd.DataFrame(
        st.session_state.history
    )

    fig2 = go.Figure()

    fig2.add_trace(
        go.Scatter(
            x=df["time"],
            y=df["rsrq"],
            mode="lines+markers",
            name="RSRQ"
        )
    )

    fig2.update_layout(
        xaxis_title="Time",
        yaxis_title="RSRQ (dB)",
        height=350
    )

    st.plotly_chart(
        fig2,
        use_container_width=True
    )


# ============================================================
# GPS POSITION
# ============================================================

st.subheader(
    "🗺️ Rover Position"
)

if lat is not None and lon is not None:

    map_df = pd.DataFrame(
        {
            "latitude": [lat],
            "longitude": [lon]
        }
    )

    st.map(
        map_df,
        latitude="latitude",
        longitude="longitude",
        zoom=16
    )

else:

    st.warning(
        "Waiting for GPS fix..."
    )


# ============================================================
# RAW DATA
# ============================================================

with st.expander(
    "View Raw Data"
):

    st.json(
        data
    )


# ============================================================
# ROVER STATUS
# ============================================================

st.subheader(
    "🚙 Rover Status"
)

if data.get(
    "rover",
    ""
) == "MOVING":

    st.success(
        "ROVER IS MOVING"
    )

else:

    st.warning(
        "ROVER STATUS UNKNOWN"
    )


# ============================================================
# AUTO REFRESH
# ============================================================

time.sleep(1)

st.rerun()