using System;
using System.IO;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;

// Reads what the PC is playing (WASAPI shared-mode loopback on the default output device) and writes it to stdout:
//   "RATE <hz>\n" then mono float32 little-endian samples, forever.
// Uses the device's own mix format, so it works with USB / Bluetooth headsets where Chromium's loopback cannot start.
public static class Loopback
{
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class MMDeviceEnumeratorCom { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice
    {
        int Activate(ref Guid iid, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object iface);
    }

    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioClient
    {
        int Initialize(int shareMode, int streamFlags, long bufferDuration, long periodicity, IntPtr format, IntPtr sessionGuid);
        int GetBufferSize(out uint frames);
        int GetStreamLatency(out long latency);
        int GetCurrentPadding(out uint padding);
        int IsFormatSupported(int shareMode, IntPtr format, out IntPtr closest);
        int GetMixFormat(out IntPtr format);
        int GetDevicePeriod(out long defaultPeriod, out long minimumPeriod);
        int Start();
        int Stop();
        int Reset();
        int SetEventHandle(IntPtr handle);
        int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object service);
    }

    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioCaptureClient
    {
        int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong devicePosition, out ulong qpcPosition);
        int ReleaseBuffer(uint frames);
        int GetNextPacketSize(out uint frames);
    }

    static void Check(int hr, string what)
    {
        if (hr < 0) throw new Exception(what + " failed (0x" + hr.ToString("X8") + ")");
    }

    public static void Run()
    {
        try { Capture(); }
        catch (Exception ex) { Console.Error.WriteLine(ex.Message); Environment.Exit(1); }
    }

    static void Capture()
    {
        IMMDeviceEnumerator en = (IMMDeviceEnumerator)(new MMDeviceEnumeratorCom());
        IMMDevice dev;
        Check(en.GetDefaultAudioEndpoint(0 /* render */, 0 /* console */, out dev), "GetDefaultAudioEndpoint");

        Guid iidClient = new Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2");
        object o;
        Check(dev.Activate(ref iidClient, 23 /* CLSCTX_ALL */, IntPtr.Zero, out o), "Activate");
        IAudioClient client = (IAudioClient)o;

        IntPtr fmt;
        Check(client.GetMixFormat(out fmt), "GetMixFormat");
        int tag = (ushort)Marshal.ReadInt16(fmt, 0);
        int ch = Marshal.ReadInt16(fmt, 2);
        int rate = Marshal.ReadInt32(fmt, 4);
        int bits = Marshal.ReadInt16(fmt, 14);
        bool isFloat = tag == 3;
        if (tag == 0xFFFE) isFloat = ((ushort)Marshal.ReadInt16(fmt, 24)) == 3;  // WAVE_FORMAT_EXTENSIBLE sub-format
        if (ch < 1) throw new Exception("Unexpected audio format");

        // shared mode + loopback flag (0x00020000), 1 second buffer
        Check(client.Initialize(0, 0x00020000, 10000000L, 0, fmt, IntPtr.Zero), "Initialize");

        Guid iidCap = new Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317");
        object capObj;
        Check(client.GetService(ref iidCap, out capObj), "GetService");
        IAudioCaptureClient cap = (IAudioCaptureClient)capObj;

        Stream stdout = Console.OpenStandardOutput();
        byte[] head = Encoding.ASCII.GetBytes("RATE " + rate + "\n");
        stdout.Write(head, 0, head.Length);
        stdout.Flush();

        Check(client.Start(), "Start");
        while (true)
        {
            uint packet;
            Check(cap.GetNextPacketSize(out packet), "GetNextPacketSize");
            if (packet == 0) { Thread.Sleep(8); continue; }
            while (packet != 0)
            {
                IntPtr data; uint frames, flags; ulong dp, qpc;
                Check(cap.GetBuffer(out data, out frames, out flags, out dp, out qpc), "GetBuffer");
                float[] mono = new float[frames];
                if ((flags & 2) == 0)  // 2 = AUDCLNT_BUFFERFLAGS_SILENT
                {
                    int bytesPer = bits / 8;
                    for (int i = 0; i < frames; i++)
                    {
                        float sum = 0;
                        for (int c = 0; c < ch; c++)
                        {
                            int off = (i * ch + c) * bytesPer;
                            float v;
                            if (isFloat && bits == 32) v = BitConverter.ToSingle(BitConverter.GetBytes(Marshal.ReadInt32(data, off)), 0);
                            else if (bits == 16) v = Marshal.ReadInt16(data, off) / 32768f;
                            else if (bits == 32) v = Marshal.ReadInt32(data, off) / 2147483648f;
                            else if (bits == 24) v = ((Marshal.ReadByte(data, off) << 8 | Marshal.ReadByte(data, off + 1) << 16 | Marshal.ReadByte(data, off + 2) << 24) >> 8) / 8388608f;
                            else v = 0;
                            sum += v;
                        }
                        mono[i] = sum / ch;
                    }
                }
                Check(cap.ReleaseBuffer(frames), "ReleaseBuffer");
                byte[] bytes = new byte[mono.Length * 4];
                Buffer.BlockCopy(mono, 0, bytes, 0, bytes.Length);
                stdout.Write(bytes, 0, bytes.Length);
                Check(cap.GetNextPacketSize(out packet), "GetNextPacketSize");
            }
            stdout.Flush();
        }
    }
}
