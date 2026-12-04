"""Local IPC client for developer tools and acceptance tests."""
import json
import socket
import struct
import time


def exact(stream, n):
    result = bytearray()
    while len(result) < n:
        b = stream.recv(n - len(result))
        if not b:
            raise ConnectionError('EOF before reply was complete')
        result.extend(b)
    return bytes(result)


def rpc(profile, command, **fields):
    endpoint = json.loads((profile / 'endpoint.json').read_text())
    address, port = endpoint['address'].rsplit(':', 1)
    if address != '127.0.0.1':
        raise ValueError('Core endpoint must be loopback')
    b = json.dumps({'version': 1, 'token': endpoint['token'], 'request': {'command': command, **fields}}, separators=(',', ':')).encode()
    with socket.create_connection((address, int(port)), timeout=5) as s:
        s.sendall(struct.pack('<I', len(b)) + b)
        n, = struct.unpack('<I', exact(s, 4))
        if not 0 < n <= 512 * 1024:
            raise ValueError("Invalid core reply length")
        return json.loads(exact(s, n))


def mutate(profile, command, **fields):
    deadline = time.monotonic() + 10
    while True:
        reply = rpc(profile, command, **fields)
        if reply.get('code') != 'busy':
            return reply
        if time.monotonic() >= deadline:
            raise TimeoutError('Writer did not progress')
        time.sleep(.01)
