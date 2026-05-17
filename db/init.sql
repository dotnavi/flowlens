-- Reset the environment for development updates
DROP TABLE IF EXISTS flow_records CASCADE;

CREATE TABLE flow_records (
    id SERIAL PRIMARY KEY,
    timestamp TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    src_ip VARCHAR(45) NOT NULL,
    dst_ip VARCHAR(45) NOT NULL,
    src_port INT NOT NULL,
    dst_port INT NOT NULL,
    protocol SMALLINT NOT NULL,          -- 6 = TCP, 17 = UDP, 1 = ICMP
    tcp_flags SMALLINT DEFAULT 0,        -- Bitwise Cumulative OR of TCP flags
    bytes BIGINT NOT NULL,               -- Layer 3 byte count (dOctets)
    packets BIGINT NOT NULL              -- Packets in the flow (dPkts)
);

-- Append remaining enterprise NetFlow v5 tracking attributes to the schema
ALTER TABLE flow_records ADD COLUMN IF NOT EXISTS input_snmp INT DEFAULT 0;   -- Ingress router interface
ALTER TABLE flow_records ADD COLUMN IF NOT EXISTS output_snmp INT DEFAULT 0;  -- Egress router interface
ALTER TABLE flow_records ADD COLUMN IF NOT EXISTS src_as INT DEFAULT 0;       -- Source Autonomous System number
ALTER TABLE flow_records ADD COLUMN IF NOT EXISTS dst_as INT DEFAULT 0;       -- Destination Autonomous System number
ALTER TABLE flow_records ADD COLUMN IF NOT EXISTS tos SMALLINT DEFAULT 0;     -- Type of Service / DSCP byte

-- Optimize queries with descending time-series and relationship indices
CREATE INDEX idx_flows_timestamp ON flow_records(timestamp DESC);
CREATE INDEX idx_flows_src_dst ON flow_records(src_ip, dst_ip);

-- Indexing for high-performance IP specific analytics filtering
CREATE INDEX IF NOT EXISTS idx_flows_drilldown ON flow_records(src_ip, dst_ip, timestamp DESC);
