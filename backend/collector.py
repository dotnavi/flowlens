import asyncio
import struct
import socket
import logging
from datetime import datetime, timezone
import asyncpg
import os

# Configure logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("flowlens-collector")

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/flowlens")

# NetFlow v5 format strings
HEADER_FORMAT = "!HHIIIIBBH"
HEADER_SIZE = 24
RECORD_FORMAT = "!4s4s4sHHIIIIHHBBBBHHBBH"
RECORD_SIZE = 48

class FlowBuffer:
    def __init__(self):
        self.buffer = []
        self.lock = asyncio.Lock()

    async def add(self, record):
        async with self.lock:
            self.buffer.append(record)

    async def flush(self):
        async with self.lock:
            data = self.buffer
            self.buffer = []
        return data

class NetFlowV5Protocol(asyncio.DatagramProtocol):
    def __init__(self, flow_buffer):
        self.flow_buffer = flow_buffer

    def connection_made(self, transport):
        self.transport = transport
        logger.info(f"UDP Server up and listening on {transport.get_extra_info('sockname')}")

    def datagram_received(self, data, addr):
        try:
            self.parse_netflow_v5(data)
        except Exception as e:
            logger.error(f"Error parsing packet from {addr}: {e}")

    def parse_netflow_v5(self, data):
        if len(data) < HEADER_SIZE:
            return

        # Parse header
        header = struct.unpack(HEADER_FORMAT, data[:HEADER_SIZE])
        version = header[0]
        count = header[1]
        unix_secs = header[3]

        if version != 5:
            logger.warning(f"Unsupported NetFlow version: {version}")
            return

        expected_size = HEADER_SIZE + (count * RECORD_SIZE)
        if len(data) < expected_size:
            logger.warning("Packet length is shorter than expected")
            return

        offset = HEADER_SIZE
        timestamp_dt = datetime.fromtimestamp(unix_secs, timezone.utc)

        for _ in range(count):
            record_data = data[offset:offset + RECORD_SIZE]
            record = struct.unpack(RECORD_FORMAT, record_data)
            
            # Unpack IP addresses
            src_ip = socket.inet_ntoa(record[0])
            dst_ip = socket.inet_ntoa(record[1])
            
            src_port = record[9]
            dst_port = record[10]
            tcp_flags = record[12]
            protocol = record[13]
            packets = record[5]
            bytes_count = record[6]
            input_snmp = record[3]
            output_snmp = record[4]
            tos = record[14]
            src_as = record[15]
            dst_as = record[16]
            
            flow_record = (
                src_ip,
                dst_ip,
                src_port,
                dst_port,
                protocol,
                tcp_flags,
                packets,
                bytes_count,
                timestamp_dt,
                input_snmp,
                output_snmp,
                tos,
                src_as,
                dst_as
            )
            
            # Since datagram_received is sync, we schedule the async add
            asyncio.create_task(self.flow_buffer.add(flow_record))
            
            offset += RECORD_SIZE


async def batch_inserter(flow_buffer: FlowBuffer):
    conn = None
    try:
        conn = await asyncpg.connect(DATABASE_URL)
        logger.info("Connected to PostgreSQL for batch insertion.")
        
        while True:
            await asyncio.sleep(5) # Insert every 5 seconds
            
            data = await flow_buffer.flush()
            if not data:
                continue
                
            try:
                await conn.executemany(
                    """
                    INSERT INTO flow_records (src_ip, dst_ip, src_port, dst_port, protocol, tcp_flags, packets, bytes, timestamp, input_snmp, output_snmp, tos, src_as, dst_as)
                    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
                    """,
                    data
                )
                logger.info(f"Inserted {len(data)} flow records into DB.")
            except Exception as e:
                logger.error(f"Error inserting into DB: {e}")
                # Optional: requeue failed items or log them
    except asyncpg.exceptions.PostgresError as e:
        logger.error(f"Postgres connection error: {e}")
    finally:
        if conn:
            await conn.close()
            
async def main():
    loop = asyncio.get_running_loop()
    flow_buffer = FlowBuffer()
    
    # Start background inserter task
    inserter_task = asyncio.create_task(batch_inserter(flow_buffer))
    
    # Start UDP Server
    transport, protocol = await loop.create_datagram_endpoint(
        lambda: NetFlowV5Protocol(flow_buffer),
        local_addr=('0.0.0.0', 2055)
    )
    
    try:
        await asyncio.sleep(3600*24) # Run forever
    finally:
        transport.close()
        inserter_task.cancel()

if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        logger.info("Collector shutting down.")
