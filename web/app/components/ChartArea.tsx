import { AreaChart, Area, Tooltip, ResponsiveContainer } from 'recharts';
interface CPUProps {
    stats_type: string;
    cpuUsage: number;
}

const ChartCPU = ({ cpuUsage }: CPUProps) => {
    const data = [
        {
          name: "Page A",
          uv: 590,
          pv: 800,
          amt: 1400,
        },
        {
          name: "Page B",
          uv: 868,
          pv: 967,
          amt: 1506,
        },
        {
          name: "Page C",
          uv: 1397,
          pv: 1098,
          amt: 989,
        },
    ]
    return (
        <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          width={500}
          height={400}
          data={data}
          margin={{
            top: 10,
            right: 30,
            left: 0,
            bottom: 0,
          }}
        >
          <Tooltip />
          <Area type="monotone" dataKey="uv" stroke="#8884d8" fill="#8884d8" />
        </AreaChart>
      </ResponsiveContainer>
    )
}


export default ChartCPU;